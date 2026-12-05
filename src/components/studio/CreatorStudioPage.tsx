import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  Check,
  Clapperboard,
  Download,
  FolderOpen,
  HardDrive,
  Keyboard,
  Lock,
  LogOut,
  Redo2,
  RefreshCw,
  Save,
  Undo2,
  X,
} from 'lucide-react';
import { isCreatorStudioOwner } from '../../shared/adminAccess';
import { useDriveStore, type MovieRecapJobClient } from '../../store/useDriveStore';
import type { CatalogMovie, TvEpisodeItem } from '../../types';
import { StudioSourceBrowser } from './StudioSourceBrowser';
import { StudioProgramMonitor } from './StudioProgramMonitor';
import { StudioTimelineDock } from './studioCoreBundle';
import {
  StudioInspectorAndRecaps,
  type InspectorTab,
} from './StudioInspectorAndRecaps';
import {
  analyzeStudioClip,
  batchExportStudioShorts,
  buildStudioMediaUrl,
  captureLiveMoment,
  deleteStudioMediaAsset,
  detectZeroAiHighlights,
  exchangeStudioSession,
  exportStudioGif,
  fetchActiveRecordings,
  fetchStudioBootstrap,
  fetchStudioDriveQuota,
  generateAiDirectorScript,
  importVodClipToStudio,
  launchStudioMatchRecap,
  launchStudioMovieRecap,
  listCloudStudioProjects,
  loadCloudStudioProject,
  publishStudioAssetShare,
  registerStudioTokenRefresher,
  renderStudioProject,
  resolveStudioLiveStream,
  saveCloudStudioProject,
  saveStudioSnapshot,
  startStudioRecording,
  stopStudioRecording,
  synthesizeAiDirectorVoiceover,
  uploadStudioMediaFile,
  type StudioAuthSession,
} from './studioApi';
import {
  formatBytesCompact,
  formatTimecode,
  getClipTrimmedDuration,
  type AiDirectorPlan,
  type CloudStudioProjectSummary,
  type DriveQuotaInfo,
  type MonitorLiveSource,
  type StudioAsset,
  type StudioBootstrapResponse,
  type StudioClipSourceKind,
  type StudioColorGrade,
  type StudioExportSettings,
  type TimelineClipItem,
  type TimelineMarker,
  type VodRecapSeed,
  type ZeroAiHighlightCandidate,
} from './studioCoreBundle';
import type { ZeroAiMontageTemplate } from './studioCoreBundle';

interface CreatorStudioPageProps {
  authUser: User | null;
  authLoading: boolean;
  onGoogleSignIn: () => Promise<void>;
  onGoogleSignOut: () => Promise<void>;
  onExitStudio: () => void;
}

export const CreatorStudioPage: React.FC<CreatorStudioPageProps> = ({
  authUser,
  authLoading,
  onGoogleSignIn,
  onGoogleSignOut,
  onExitStudio,
}) => {
  const [studioSession, setStudioSession] = useState<StudioAuthSession | null>(null);
  const [localPreviewActive, setLocalPreviewActive] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authExchanging, setAuthExchanging] = useState(false);

  const canUseLocalPreview = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const h = window.location.hostname.toLowerCase();
    return (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h.endsWith('.run.app') ||
      h.endsWith('.googleusercontent.com') ||
      h.includes('aistudio')
    );
  }, []);

  const [workspace, setWorkspace] = useState<StudioBootstrapResponse | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{ type: 'info' | 'error'; text: string } | null>(
    null
  );
  const [busyActionLabel, setBusyActionLabel] = useState<string | null>(null);
  const [lastDraftSavedAt, setLastDraftSavedAt] = useState<number | null>(null);
  const [showShortcutsPopover, setShowShortcutsPopover] = useState(false);

  // Mobile responsive column switcher
  const [mobilePane, setMobilePane] = useState<'sources' | 'monitor' | 'inspector'>('monitor');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('clip');

  // Active monitor & timeline state
  const [monitorMode, setMonitorMode] = useState<'timeline' | 'live'>('timeline');
  const [liveSource, setLiveSource] = useState<MonitorLiveSource | null>(null);
  const [liveResolving, setLiveResolving] = useState(false);
  const [liveResolveError, setLiveResolveError] = useState<string | null>(null);
  const liveResolveSeqRef = useRef(0);
  const [previewAsset, setPreviewAsset] = useState<{
    label: string;
    videoUrl: string;
    posterUrl?: string;
    durationSec: number;
  } | null>(null);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);

  const [clips, setClips] = useState<TimelineClipItem[]>([]);
  const [selectedClipUid, setSelectedClipUid] = useState<string | null>(null);
  const [historyState, setHistoryState] = useState<{
    past: TimelineClipItem[][];
    future: TimelineClipItem[][];
  }>({ past: [], future: [] });
  const clipsRef = useRef<TimelineClipItem[]>(clips);
  clipsRef.current = clips;
  const historyRef = useRef(historyState);
  historyRef.current = historyState;
  const draftRestoredRef = useRef(false);

  const commitClips = useCallback(
    (updater: (prev: TimelineClipItem[]) => TimelineClipItem[]) => {
      const prev = clipsRef.current;
      const next = updater(prev);
      if (next === prev) return;
      clipsRef.current = next;
      setClips(next);
      setHistoryState((h) => ({
        past: [...h.past.slice(-39), prev],
        future: [],
      }));
    },
    []
  );

  const handleUndo = useCallback(() => {
    const h = historyRef.current;
    if (h.past.length === 0) return;
    const previous = h.past[h.past.length - 1];
    const current = clipsRef.current;
    clipsRef.current = previous;
    setClips(previous);
    setSelectedClipUid((sel) =>
      previous.some((c) => c.uid === sel) ? sel : previous[0]?.uid || null
    );
    setHistoryState({
      past: h.past.slice(0, -1),
      future: [current, ...h.future].slice(0, 40),
    });
  }, []);

  const handleRedo = useCallback(() => {
    const h = historyRef.current;
    if (h.future.length === 0) return;
    const next = h.future[0];
    const current = clipsRef.current;
    clipsRef.current = next;
    setClips(next);
    setSelectedClipUid((sel) =>
      next.some((c) => c.uid === sel) ? sel : next[0]?.uid || null
    );
    setHistoryState({
      past: [...h.past, current].slice(-40),
      future: h.future.slice(1),
    });
  }, []);

  // AI Director + Recap seeds
  const [aiPlan, setAiPlan] = useState<AiDirectorPlan | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiVoiceoverBusy, setAiVoiceoverBusy] = useState(false);
  const [seekRequest, setSeekRequest] = useState<{ sec: number; seq: number } | null>(null);
  const [vodRecapSeed, setVodRecapSeed] = useState<VodRecapSeed | null>(null);
  const [activeMovieRecapJob, setActiveMovieRecapJob] = useState<MovieRecapJobClient | null>(null);
  const recapUnsubRef = useRef<(() => void) | null>(null);

  const [matchRecapSeed, setMatchRecapSeed] = useState<{
    matchKey: string;
    homeTeam: string;
    awayTeam: string;
    scoreLabel?: string;
    streamUrl?: string;
  } | null>(null);
  const [matchRecapBusy, setMatchRecapBusy] = useState(false);

  // Export settings
  const [exportSettings, setExportSettings] = useState<StudioExportSettings>({
    title: 'Proyecto Riffan Studio',
    aspectRatio: '16:9',
    resolution: '720p',
    cropMode: 'letterbox',
    transition: 'cut',
    watermark: true,
    loudnorm: true,
    introTitleCard: '',
    audioTrackAssetId: '',
    audioMixVolume: 0.25,
    smartCopy: false,
    audioDucking: false,
    audioPreset: 'none',
    splitPartSec: 0,
  });
  const [renderBusy, setRenderBusy] = useState(false);
  const [renderProgress, setRenderProgress] = useState<{ pct: number; message: string } | null>(null);
  const [lastExportedAsset, setLastExportedAsset] = useState<StudioAsset | null>(null);
  const [publishedShareUrl, setPublishedShareUrl] = useState<string | null>(null);

  // Zero-AI Pro Tools + Google Drive Cloud Projects & Quota state
  const [markers, setMarkers] = useState<TimelineMarker[]>([]);
  const [zeroAiHighlights, setZeroAiHighlights] = useState<ZeroAiHighlightCandidate[]>([]);
  const [zeroAiDetectBusy, setZeroAiDetectBusy] = useState(false);
  const [batchShortsBusy, setBatchShortsBusy] = useState(false);
  const [gifExportBusy, setGifExportBusy] = useState(false);
  const [driveQuota, setDriveQuota] = useState<DriveQuotaInfo | null>(null);
  const [cloudProjects, setCloudProjects] = useState<CloudStudioProjectSummary[]>([]);
  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const [loadingProjects, setLoadingProjects] = useState(false);
  const [savingProject, setSavingProject] = useState(false);
  const [activeProjectId, setActiveProjectId] = useState<string | undefined>(undefined);

  const isOwner = Boolean(authUser && !authUser.isAnonymous && isCreatorStudioOwner(authUser.email));
  const hasStudioAccess = (isOwner && Boolean(studioSession)) || (localPreviewActive && Boolean(studioSession));

  useEffect(() => {
    return () => {
      recapUnsubRef.current?.();
      recapUnsubRef.current = null;
    };
  }, []);

  // Exchange Firebase Google ID Token for strict Studio Bearer + Media token in memory
  useEffect(() => {
    let cancelled = false;
    if (authLoading) return;
    if (!authUser || authUser.isAnonymous || !isCreatorStudioOwner(authUser.email)) {
      registerStudioTokenRefresher(null);
      if (!localPreviewActive) {
        setStudioSession(null);
        setWorkspace(null);
      }
      return;
    }

    registerStudioTokenRefresher(async () => {
      const freshIdToken = await authUser.getIdToken(true);
      const sess = await exchangeStudioSession(freshIdToken);
      if (!cancelled) {
        setStudioSession(sess);
      }
      return sess.token;
    });

    setAuthExchanging(true);
    setAuthError(null);
    void authUser
      .getIdToken()
      .then((idToken) => exchangeStudioSession(idToken))
      .then((sess) => {
        if (!cancelled) {
          setStudioSession(sess);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setStudioSession(null);
          setAuthError((err as Error)?.message || 'Acceso denegado al Estudio Pro.');
        }
      })
      .finally(() => {
        if (!cancelled) setAuthExchanging(false);
      });

    return () => {
      cancelled = true;
      registerStudioTokenRefresher(null);
    };
  }, [authLoading, authUser, localPreviewActive]);

  const attachRecapSubscription = useCallback(
    (job: MovieRecapJobClient) => {
      setActiveMovieRecapJob(job);
      if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
        return;
      }
      recapUnsubRef.current?.();
      recapUnsubRef.current = useDriveStore
        .getState()
        .subscribeMovieRecapStream(job.id, (updated) => {
          setActiveMovieRecapJob(updated);
          if (updated.status === 'completed') {
            void fetchStudioBootstrap(studioSession?.token || '')
              .then((ws) => setWorkspace(ws))
              .catch(() => {});
            setStatusNotice({
              type: 'info',
              text: `Resumen completado: ${updated.title}. Ya disponible en Biblioteca.`,
            });
          } else if (updated.status === 'failed') {
            setStatusNotice({
              type: 'error',
              text: updated.error || updated.statusMessage || `Error generando resumen de ${updated.title}.`,
            });
          }
        });
    },
    [studioSession?.token]
  );

  const refreshWorkspace = useCallback(async (tokenOverride?: string) => {
    const tk = tokenOverride !== undefined ? tokenOverride : studioSession?.token ?? '';
    if (!studioSession && tokenOverride === undefined) return;
    setLoadingWorkspace(true);
    try {
      const data = await fetchStudioBootstrap(tk);
      setWorkspace(data);
      const runningRecap = data.movieRecaps?.find(
        (r) =>
          r.status === 'queued' ||
          r.status === 'resolving' ||
          r.status === 'rendering' ||
          r.status === 'stitching'
      );
      const latestRecap = runningRecap || data.movieRecaps?.[0];
      if (latestRecap) {
        setActiveMovieRecapJob((prev) => {
          if (!prev) {
            if (runningRecap) {
              queueMicrotask(() => attachRecapSubscription(runningRecap));
            }
            return latestRecap;
          }
          const matching = data.movieRecaps.find((r) => r.id === prev.id);
          return matching || prev;
        });
      }
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: (err as Error)?.message || 'Error actualizando el estudio.',
      });
    } finally {
      setLoadingWorkspace(false);
    }
  }, [studioSession?.token, attachRecapSubscription]);

  const refreshDriveQuota = useCallback(
    async (force = false) => {
      if (!studioSession?.token) return;
      try {
        const res = await fetchStudioDriveQuota(studioSession.token, force);
        setDriveQuota(res.quota);
      } catch {
        // ignore transient quota fetch error
      }
    },
    [studioSession?.token]
  );

  useEffect(() => {
    if (studioSession) {
      void refreshWorkspace(studioSession.token);
      if (studioSession.token) {
        void refreshDriveQuota(false);
      }
    }
  }, [studioSession, refreshWorkspace, refreshDriveQuota]);

  // Poll live recording elapsedSec & bytesWritten while a recording is active
  const hasActiveRecording = Boolean(
    workspace?.recordings.some((r) => r.status === 'recording' || r.status === 'finalizing')
  );
  useEffect(() => {
    if (!hasActiveRecording || !studioSession?.token) return;
    const timer = window.setInterval(() => {
      void fetchActiveRecordings(studioSession.token)
        .then((recs) => {
          setWorkspace((prev) => (prev ? { ...prev, recordings: recs } : prev));
        })
        .catch(() => {});
    }, 2500);
    return () => window.clearInterval(timer);
  }, [hasActiveRecording, studioSession?.token]);

  const buildAssetUrl = useCallback(
    (assetId: string, kind: 'video' | 'poster', download = false) =>
      buildStudioMediaUrl(assetId, studioSession?.mediaToken || '', kind, download),
    [studioSession?.mediaToken]
  );

  // Automatic debounced draft persistence in localStorage
  const STUDIO_DRAFT_STORAGE_KEY = 'riffan_studio_draft_v1';
  useEffect(() => {
    if (!studioSession?.token || !draftRestoredRef.current) return;
    const timer = window.setTimeout(() => {
      try {
        const serializedClips = clips.map(({ analyzing: _a, analysis: _an, ...rest }) => rest);
        const savedNow = Date.now();
        window.localStorage.setItem(
          STUDIO_DRAFT_STORAGE_KEY,
          JSON.stringify({
            clips: serializedClips,
            exportSettings,
            savedAt: savedNow,
          })
        );
        setLastDraftSavedAt(savedNow);
      } catch {
        // ignore storage quota errors
      }
    }, 800);
    return () => window.clearTimeout(timer);
  }, [clips, exportSettings, studioSession?.token]);

  // Restore saved Studio draft once workspace assets and fresh mediaToken are ready
  useEffect(() => {
    if (draftRestoredRef.current || !workspace || !studioSession?.mediaToken) return;
    draftRestoredRef.current = true;
    if (clips.length > 0) return;
    try {
      const raw = window.localStorage.getItem(STUDIO_DRAFT_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        clips?: TimelineClipItem[];
        exportSettings?: Partial<StudioExportSettings>;
        savedAt?: number;
      };
      if (parsed.exportSettings && typeof parsed.exportSettings === 'object') {
        setExportSettings((prev) => ({ ...prev, ...parsed.exportSettings }));
      }
      if (Array.isArray(parsed.clips) && parsed.clips.length > 0) {
        const assetMap = new Map(workspace.assets.map((a) => [a.id, a]));
        const restored = parsed.clips
          .filter((c) => c && typeof c.uid === 'string' && typeof c.sourceId === 'string')
          .map((c) => {
            if (c.sourceKind === 'studio') {
              const asset = assetMap.get(c.sourceId);
              return {
                ...c,
                previewVideoUrl: buildAssetUrl(c.sourceId, 'video'),
                posterUrl: asset?.hasPoster ? buildAssetUrl(c.sourceId, 'poster') : undefined,
              };
            }
            return c;
          });
        if (restored.length > 0) {
          setClips(restored);
          setSelectedClipUid(restored[0].uid);
          setStatusNotice({
            type: 'info',
            text: `Borrador restaurado automáticamente (${restored.length} clip${restored.length === 1 ? '' : 's'}).`,
          });
        }
      }
    } catch {
      // ignore corrupted draft payload
    }
  }, [workspace, studioSession?.mediaToken, clips.length, buildAssetUrl]);

  const selectedClip = useMemo(
    () => clips.find((c) => c.uid === selectedClipUid) || null,
    [clips, selectedClipUid]
  );

  const audioAssets = useMemo(
    () => (workspace?.assets || []).filter((a) => a.kind === 'audio'),
    [workspace?.assets]
  );

  const attachedAudioAsset = useMemo(
    () => audioAssets.find((a) => a.id === exportSettings.audioTrackAssetId) || null,
    [audioAssets, exportSettings.audioTrackAssetId]
  );

  const bgmAudioUrl = useMemo(
    () => (attachedAudioAsset ? buildAssetUrl(attachedAudioAsset.id, 'video', false) : null),
    [attachedAudioAsset, buildAssetUrl]
  );

  const missingAssetIds = useMemo(() => {
    if (!workspace?.assets) return new Set<string>();
    const validIds = new Set(workspace.assets.map((a) => a.id));
    const missing = new Set<string>();
    for (const c of clips) {
      if (c.sourceKind === 'studio' && !validIds.has(c.sourceId)) {
        missing.add(c.sourceId);
      }
    }
    return missing;
  }, [workspace?.assets, clips]);

  const totalTimelineSec = useMemo(
    () => clips.reduce((acc, c) => acc + getClipTrimmedDuration(c), 0),
    [clips]
  );

  const handleAddClipToTimeline = useCallback(
    (opts: {
      sourceKind: StudioClipSourceKind;
      sourceId: string;
      partKey?: string;
      label: string;
      durationSec: number;
      previewVideoUrl: string;
      posterUrl?: string;
    }) => {
      const uid = `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const safeDur = Math.max(1, Number(opts.durationSec || 10));
      const newClip: TimelineClipItem = {
        uid,
        sourceKind: opts.sourceKind,
        sourceId: opts.sourceId,
        partKey: opts.partKey,
        label: opts.label,
        durationSec: safeDur,
        inSec: 0,
        outSec: safeDur,
        speed: 1,
        colorGrade: 'natural',
        overlayTitle: '',
        subtitleText: '',
        volume: 1,
        previewVideoUrl: opts.previewVideoUrl,
        posterUrl: opts.posterUrl,
      };
      commitClips((prev) => [...prev, newClip]);
      setSelectedClipUid(uid);
      setPreviewAsset(null);
      setMonitorMode('timeline');
      setMobilePane('monitor');
    },
    [commitClips]
  );

  const handleUpdateSelectedClip = useCallback(
    (patch: Partial<TimelineClipItem>) => {
      if (!selectedClipUid) return;
      commitClips((prev) =>
        prev.map((c) => (c.uid === selectedClipUid ? { ...c, ...patch } : c))
      );
    },
    [selectedClipUid, commitClips]
  );

  const handleMarkIn = useCallback(
    (sec: number) => {
      if (!selectedClip) return;
      const clamped = Math.max(0, Math.min(selectedClip.outSec - 0.5, sec));
      handleUpdateSelectedClip({ inSec: Number(clamped.toFixed(1)) });
    },
    [selectedClip, handleUpdateSelectedClip]
  );

  const handleMarkOut = useCallback(
    (sec: number) => {
      if (!selectedClip) return;
      const clamped = Math.min(selectedClip.durationSec, Math.max(selectedClip.inSec + 0.5, sec));
      handleUpdateSelectedClip({ outSec: Number(clamped.toFixed(1)) });
    },
    [selectedClip, handleUpdateSelectedClip]
  );

  const handleSplitAtPlayhead = useCallback(
    (sec: number) => {
      if (!selectedClip) return;
      if (sec <= selectedClip.inSec + 0.5 || sec >= selectedClip.outSec - 0.5) {
        setStatusNotice({
          type: 'info',
          text: 'Sitúa el cabezal dentro del rango Entrada/Salida del clip para dividirlo.',
        });
        return;
      }
      const splitSec = Number(
        Math.max(selectedClip.inSec + 0.5, Math.min(selectedClip.outSec - 0.5, sec)).toFixed(1)
      );
      const rightUid = `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
      commitClips((prev) => {
        const idx = prev.findIndex((c) => c.uid === selectedClip.uid);
        if (idx < 0) return prev;
        const orig = prev[idx];
        const origAnalysis = orig.analysis;
        const leftThumbs = origAnalysis?.thumbnails.filter((t) => t.timeSec <= splitSec) || [];
        const rightThumbs = origAnalysis?.thumbnails.filter((t) => t.timeSec >= splitSec) || [];
        const left: TimelineClipItem = {
          ...orig,
          outSec: splitSec,
          analysis: origAnalysis
            ? {
                ...origAnalysis,
                thumbnails: leftThumbs.length > 0 ? leftThumbs : origAnalysis.thumbnails,
              }
            : undefined,
        };
        const right: TimelineClipItem = {
          ...orig,
          uid: rightUid,
          label: `${orig.label} (Parte 2)`,
          inSec: splitSec,
          analysis: origAnalysis
            ? {
                ...origAnalysis,
                thumbnails: rightThumbs.length > 0 ? rightThumbs : origAnalysis.thumbnails,
              }
            : undefined,
        };
        return [...prev.slice(0, idx), left, right, ...prev.slice(idx + 1)];
      });
      setSelectedClipUid(rightUid);
    },
    [selectedClip, commitClips]
  );

  // NLE Keyboard Shortcuts: Ctrl/Cmd+Z (Undo), Ctrl/Cmd+Y / Ctrl/Cmd+Shift+Z (Redo), I (Mark In), O (Mark Out), S (Split)
  useEffect(() => {
    if (!studioSession?.token) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
        return;
      }
      if ((mod && key === 'z' && e.shiftKey) || (mod && key === 'y')) {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (!mod && !e.altKey && monitorMode === 'timeline' && selectedClip) {
        if (key === 'i') {
          e.preventDefault();
          handleMarkIn(currentTimeSec);
        } else if (key === 'o') {
          e.preventDefault();
          handleMarkOut(currentTimeSec);
        } else if (key === 's') {
          e.preventDefault();
          handleSplitAtPlayhead(currentTimeSec);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    studioSession?.token,
    monitorMode,
    selectedClip,
    currentTimeSec,
    handleUndo,
    handleRedo,
    handleMarkIn,
    handleMarkOut,
    handleSplitAtPlayhead,
  ]);

  const handleClipEndedAdvance = useCallback(() => {
    if (!selectedClipUid) return;
    const idx = clips.findIndex((c) => c.uid === selectedClipUid);
    if (idx >= 0 && idx + 1 < clips.length) {
      const nextClip = clips[idx + 1];
      setSelectedClipUid(nextClip.uid);
      setPreviewAsset(null);
    }
  }, [clips, selectedClipUid]);

  const handleAnalyzeClip = useCallback(
    async (clip: TimelineClipItem) => {
      if (!studioSession?.token) return;
      setClips((prev) =>
        prev.map((c) => (c.uid === clip.uid ? { ...c, analyzing: true } : c))
      );
      try {
        const analysis = await analyzeStudioClip(studioSession.token, {
          sourceKind: clip.sourceKind,
          sourceId: clip.sourceId,
          partKey: clip.partKey,
        });
        setClips((prev) =>
          prev.map((c) =>
            c.uid === clip.uid
              ? {
                  ...c,
                  analyzing: false,
                  analysis,
                  durationSec: analysis.durationSec || c.durationSec,
                  outSec: Math.min(analysis.durationSec || c.durationSec, c.outSec || analysis.durationSec),
                }
              : c
          )
        );
      } catch (err) {
        setClips((prev) =>
          prev.map((c) => (c.uid === clip.uid ? { ...c, analyzing: false } : c))
        );
        setStatusNotice({
          type: 'error',
          text: (err as Error)?.message || 'No se pudieron extraer los fotogramas.',
        });
      }
    },
    [studioSession?.token]
  );

  const handleStartRecording = useCallback(
    async (source: MonitorLiveSource) => {
      if (!studioSession?.token) return;
      setBusyActionLabel('Iniciando grabación DVR...');
      setStatusNotice(null);
      try {
        const rec = await startStudioRecording(studioSession.token, {
          streamUrl: source.streamUrl,
          resolverType: source.resolverType,
          tracks: source.tracks,
          title: source.title,
          channelName: source.channelName,
          category: source.category,
          aspectRatio: exportSettings.aspectRatio,
        });
        setWorkspace((prev) =>
          prev ? { ...prev, recordings: [rec, ...prev.recordings] } : prev
        );
        setLiveSource(source);
        setMonitorMode('live');
        setMobilePane('monitor');
        setStatusNotice({ type: 'info', text: `Grabación DVR iniciada: ${source.title}` });
      } catch (err) {
        setStatusNotice({
          type: 'error',
          text: (err as Error)?.message || 'No se pudo iniciar la grabación.',
        });
      } finally {
        setBusyActionLabel(null);
      }
    },
    [studioSession?.token, exportSettings.aspectRatio]
  );

  const handleStopRecording = useCallback(
    async (recId: string) => {
      if (!studioSession?.token) return;
      setBusyActionLabel('Finalizando MP4 de la grabación...');
      try {
        const result = await stopStudioRecording(studioSession.token, recId);
        await refreshWorkspace();
        if (result.asset) {
          handleAddClipToTimeline({
            sourceKind: 'studio',
            sourceId: result.asset.id,
            label: result.asset.title,
            durationSec: result.asset.durationSec,
            previewVideoUrl: buildAssetUrl(result.asset.id, 'video'),
            posterUrl: result.asset.hasPoster
              ? buildAssetUrl(result.asset.id, 'poster')
              : undefined,
          });
          setStatusNotice({
            type: 'info',
            text: `Grabación guardada y añadida al timeline: ${result.asset.title}`,
          });
        }
      } catch (err) {
        setStatusNotice({
          type: 'error',
          text: (err as Error)?.message || 'Error al detener grabación.',
        });
      } finally {
        setBusyActionLabel(null);
      }
    },
    [studioSession?.token, refreshWorkspace, handleAddClipToTimeline, buildAssetUrl]
  );

  const handleCaptureMoment = useCallback(
    async (source: MonitorLiveSource) => {
      if (!studioSession?.token) return;
      setBusyActionLabel('Capturando gol / momento (28s)...');
      setStatusNotice(null);
      try {
        const asset = await captureLiveMoment(studioSession.token, {
          streamUrl: source.streamUrl,
          resolverType: source.resolverType,
          tracks: source.tracks,
          durationSec: 28,
          aspectRatio: exportSettings.aspectRatio === '9:16' ? '9:16' : '16:9',
          cropMode: exportSettings.cropMode === 'smart_pan' ? 'smart_pan' : 'letterbox',
          title: source.title,
          scoreLabel: source.scoreLabel,
          channelName: source.channelName,
          autoCenterAudio: true,
        });
        await refreshWorkspace();
        handleAddClipToTimeline({
          sourceKind: 'studio',
          sourceId: asset.id,
          label: asset.title,
          durationSec: asset.durationSec,
          previewVideoUrl: buildAssetUrl(asset.id, 'video'),
          posterUrl: asset.hasPoster ? buildAssetUrl(asset.id, 'poster') : undefined,
        });
        setStatusNotice({
          type: 'info',
          text: `Momento capturado con pico de audio y añadido al timeline.`,
        });
      } catch (err) {
        setStatusNotice({
          type: 'error',
          text: (err as Error)?.message || 'No se pudo capturar el momento en directo.',
        });
      } finally {
        setBusyActionLabel(null);
      }
    },
    [
      studioSession?.token,
      exportSettings.aspectRatio,
      exportSettings.cropMode,
      refreshWorkspace,
      handleAddClipToTimeline,
      buildAssetUrl,
    ]
  );

  const handleUploadFile = useCallback(
    async (file: File) => {
      if (!studioSession?.token) return;
      setBusyActionLabel(`Subiendo ${file.name} (0%)...`);
      try {
        const asset = await uploadStudioMediaFile(studioSession.token, file, (pct) => {
          setBusyActionLabel(`Subiendo ${file.name} (${pct}%)...`);
        });
        await refreshWorkspace();
        if (asset.kind === 'audio') {
          setExportSettings((prev) => ({ ...prev, audioTrackAssetId: asset.id }));
          setStatusNotice({ type: 'info', text: `Audio A1 cargado: ${asset.title}` });
        } else {
          handleAddClipToTimeline({
            sourceKind: 'studio',
            sourceId: asset.id,
            label: asset.title,
            durationSec: asset.durationSec,
            previewVideoUrl: buildAssetUrl(asset.id, 'video'),
            posterUrl: asset.hasPoster ? buildAssetUrl(asset.id, 'poster') : undefined,
          });
        }
      } catch (err) {
        setStatusNotice({
          type: 'error',
          text: (err as Error)?.message || 'No se pudo subir el archivo.',
        });
      } finally {
        setBusyActionLabel(null);
      }
    },
    [studioSession?.token, refreshWorkspace, handleAddClipToTimeline, buildAssetUrl]
  );

  const handleImportVodClipToTimeline = useCallback(
    async (opts: { item: CatalogMovie; episode?: TvEpisodeItem; streamUrl: string }) => {
      if (!studioSession?.token) return;
      setBusyActionLabel('Importando escena a Timeline V1...');
      try {
        const title = opts.episode
          ? `${opts.item.title} - T${opts.episode.seasonNumber}E${opts.episode.episodeNumber} · ${opts.episode.title || 'Escena'}`
          : `${opts.item.title} · Escena`;
        const asset = await importVodClipToStudio(studioSession.token, {
          streamUrl: opts.streamUrl,
          title,
          startSec: 60,
          durationSec: 35,
          aspectRatio: exportSettings.aspectRatio === '9:16' ? '9:16' : '16:9',
          category: 'cine',
        });
        await refreshWorkspace();
        handleAddClipToTimeline({
          sourceKind: 'studio',
          sourceId: asset.id,
          label: asset.title,
          durationSec: asset.durationSec,
          previewVideoUrl: buildAssetUrl(asset.id, 'video'),
          posterUrl: asset.hasPoster ? buildAssetUrl(asset.id, 'poster') : undefined,
        });
        setStatusNotice({
          type: 'info',
          text: `Escena "${title}" importada y colocada en Timeline V1`,
        });
      } catch (err) {
        setStatusNotice({
          type: 'error',
          text: (err as Error)?.message || 'No se pudo importar la escena de vídeo.',
        });
      } finally {
        setBusyActionLabel(null);
      }
    },
    [
      studioSession?.token,
      exportSettings.aspectRatio,
      refreshWorkspace,
      handleAddClipToTimeline,
      buildAssetUrl,
    ]
  );

  const handleImportVodSceneFromLive = useCallback(
    async (source: MonitorLiveSource, playheadSec: number) => {
      if (!studioSession?.token || !source.streamUrl) return;
      setBusyActionLabel('Importando escena 35s a Timeline V1...');
      try {
        const startSec = Math.max(0, Math.round(playheadSec || 0));
        const asset = await importVodClipToStudio(studioSession.token, {
          streamUrl: source.streamUrl,
          title: `${source.title || 'Escena'} (Min ${Math.round(startSec / 60)})`,
          startSec,
          durationSec: 35,
          aspectRatio: exportSettings.aspectRatio === '9:16' ? '9:16' : '16:9',
          category: source.category || 'cine',
        });
        await refreshWorkspace();
        handleAddClipToTimeline({
          sourceKind: 'studio',
          sourceId: asset.id,
          label: asset.title,
          durationSec: asset.durationSec,
          previewVideoUrl: buildAssetUrl(asset.id, 'video'),
          posterUrl: asset.hasPoster ? buildAssetUrl(asset.id, 'poster') : undefined,
        });
        setStatusNotice({
          type: 'info',
          text: `Escena de "${source.title}" añadida a Timeline V1`,
        });
      } catch (err) {
        setStatusNotice({
          type: 'error',
          text: (err as Error)?.message || 'No se pudo importar la escena.',
        });
      } finally {
        setBusyActionLabel(null);
      }
    },
    [
      studioSession?.token,
      exportSettings.aspectRatio,
      refreshWorkspace,
      handleAddClipToTimeline,
      buildAssetUrl,
    ]
  );

  const handleRenderMaster = useCallback(async () => {
    if (!studioSession?.token || clips.length === 0) return;
    setRenderBusy(true);
    setRenderProgress({ pct: 5, message: 'Iniciando renderizado Master MP4...' });
    setStatusNotice(null);
    setPublishedShareUrl(null);
    setBusyActionLabel('Renderizando Master MP4 + Backup Drive (5%)...');
    try {
      const exported = await renderStudioProject(
        studioSession.token,
        {
          ...exportSettings,
          clips: clips.map((c) => ({
            sourceKind: c.sourceKind,
            sourceId: c.sourceId,
            partKey: c.partKey,
            label: c.label,
            inSec: c.inSec,
            outSec: c.outSec,
            speed: c.speed,
            colorGrade: c.colorGrade,
            overlayTitle: c.overlayTitle,
            subtitleText: c.subtitleText,
            volume: c.volume,
            kenBurns: c.kenBurns,
            fadeInSec: c.fadeInSec,
            fadeOutSec: c.fadeOutSec,
          })),
        },
        (pct, msg) => {
          setRenderProgress({ pct, message: msg });
          setBusyActionLabel(`${msg} (${pct}%)`);
        }
      );
      setLastExportedAsset(exported);
      setPreviewAsset({
        label: exported.title,
        videoUrl: buildAssetUrl(exported.id, 'video'),
        posterUrl: exported.hasPoster ? buildAssetUrl(exported.id, 'poster') : undefined,
        durationSec: exported.durationSec,
      });
      setMonitorMode('timeline');
      await refreshWorkspace();
      void refreshDriveQuota(true);
      setStatusNotice({
        type: 'info',
        text: `Master MP4 exportado (${formatTimecode(exported.durationSec, false)}) y enviado automáticamente a Google Drive.`,
      });
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: (err as Error)?.message || 'No se pudo renderizar el proyecto MP4.',
      });
    } finally {
      setRenderBusy(false);
      setRenderProgress(null);
      setBusyActionLabel(null);
    }
  }, [studioSession?.token, clips, exportSettings, buildAssetUrl, refreshWorkspace, refreshDriveQuota]);

  // ── Zero-AI Pro Tools & Cloud Project Handlers ──────────────────────────
  const handleSaveCloudProject = useCallback(async () => {
    if (!studioSession?.token || savingProject) return;
    setSavingProject(true);
    try {
      const serializedClips = clips.map(({ analyzing: _a, analysis: _an, ...rest }) => rest);
      const saved = await saveCloudStudioProject(studioSession.token, {
        id: activeProjectId,
        name: exportSettings.title || 'Proyecto Riffan Studio',
        payload: {
          clips: serializedClips,
          exportSettings,
          markers,
        },
      });
      setActiveProjectId(saved.id);
      setLastDraftSavedAt(saved.updatedAt);
      setStatusNotice({
        type: 'info',
        text: saved.syncedToDrive
          ? `Proyecto "${saved.name}" guardado en Google Drive (Proyectos JSON).`
          : `Proyecto "${saved.name}" guardado localmente (se subirá a Drive al conectar).`,
      });
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: (err as Error)?.message || 'No se pudo guardar el proyecto en la nube.',
      });
    } finally {
      setSavingProject(false);
    }
  }, [studioSession?.token, savingProject, clips, activeProjectId, exportSettings, markers]);

  const handleOpenCloudProjectsModal = useCallback(async () => {
    if (!studioSession?.token) return;
    setShowProjectsModal(true);
    setLoadingProjects(true);
    try {
      const list = await listCloudStudioProjects(studioSession.token);
      setCloudProjects(list);
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: (err as Error)?.message || 'No se pudieron cargar tus proyectos de Drive.',
      });
    } finally {
      setLoadingProjects(false);
    }
  }, [studioSession?.token]);

  const handleLoadCloudProject = useCallback(
    async (proj: CloudStudioProjectSummary) => {
      if (!studioSession?.token) return;
      setBusyActionLabel(`Abriendo proyecto "${proj.name}"...`);
      try {
        const loaded = await loadCloudStudioProject(studioSession.token, proj.id, proj.driveFileId);
        const p = loaded.payload as {
          clips?: TimelineClipItem[];
          exportSettings?: Partial<StudioExportSettings>;
          markers?: TimelineMarker[];
        };
        if (p.exportSettings) {
          setExportSettings((prev) => ({ ...prev, ...p.exportSettings }));
        }
        if (Array.isArray(p.markers)) {
          setMarkers(p.markers);
        }
        if (Array.isArray(p.clips)) {
          const assetMap = new Map((workspace?.assets || []).map((a) => [a.id, a]));
          const hydrated = p.clips.map((c) => {
            if (c.sourceKind === 'studio') {
              const asset = assetMap.get(c.sourceId);
              return {
                ...c,
                previewVideoUrl: buildAssetUrl(c.sourceId, 'video'),
                posterUrl: asset?.hasPoster ? buildAssetUrl(c.sourceId, 'poster') : undefined,
              };
            }
            return c;
          });
          setClips(hydrated);
          setSelectedClipUid(hydrated[0]?.uid || null);
        }
        setActiveProjectId(loaded.id);
        setShowProjectsModal(false);
        setStatusNotice({
          type: 'info',
          text: `Proyecto "${loaded.name}" cargado desde ${proj.source === 'drive' ? 'Google Drive' : 'caché local'}.`,
        });
      } catch (err) {
        setStatusNotice({
          type: 'error',
          text: (err as Error)?.message || 'No se pudo abrir el proyecto.',
        });
      } finally {
        setBusyActionLabel(null);
      }
    },
    [studioSession?.token, workspace?.assets, buildAssetUrl]
  );

  const handleAddMarker = useCallback((sec: number, customLabel?: string) => {
    const palette: TimelineMarker['color'][] = ['amber', 'emerald', 'cyan', 'rose', 'violet'];
    setMarkers((prev) => {
      const nextIdx = prev.length + 1;
      return [
        ...prev,
        {
          id: `mk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          timeSec: Number(Math.max(0, sec).toFixed(1)),
          label: customLabel || `Marca #${nextIdx}`,
          color: palette[prev.length % palette.length],
        },
      ]
        .sort((a, b) => a.timeSec - b.timeSec)
        .slice(0, 32);
    });
  }, []);

  const handleInsertInstantReplay = useCallback(
    (uid: string) => {
      commitClips((prev) => {
        const idx = prev.findIndex((c) => c.uid === uid);
        if (idx < 0) return prev;
        const src = prev[idx];
        const span = Math.min(8, Math.max(2, src.outSec - src.inSec));
        const replayIn = Number(Math.max(src.inSec, src.outSec - span).toFixed(1));
        const replayClip: TimelineClipItem = {
          ...src,
          uid: `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
          label: `${src.label} · Replay 0.5x`,
          inSec: replayIn,
          outSec: src.outSec,
          speed: 0.5,
          overlayTitle: src.overlayTitle || 'REPETICIÓN · 0.5x',
        };
        return [...prev.slice(0, idx + 1), replayClip, ...prev.slice(idx + 1)];
      });
      setStatusNotice({
        type: 'info',
        text: 'Repetición instantánea 0.5x insertada detrás del clip.',
      });
    },
    [commitClips]
  );

  const handleDetectZeroAiHighlights = useCallback(
    async (mode: 'football' | 'movie' | 'viral', clipDurationSec: number, maxHighlights: number) => {
      if (!studioSession?.token || !selectedClip) return;
      setZeroAiDetectBusy(true);
      setStatusNotice(null);
      try {
        const res = await detectZeroAiHighlights(studioSession.token, {
          sourceKind: selectedClip.sourceKind,
          sourceId: selectedClip.sourceId,
          partKey: selectedClip.partKey,
          mode,
          clipDurationSec,
          maxHighlights,
        });
        setZeroAiHighlights(res.highlights);
        setStatusNotice({
          type: 'info',
          text: `Detectados ${res.highlights.length} momentos clave (${res.sceneCutsCount} cambios de escena) sin IA de pago.`,
        });
      } catch (err) {
        setStatusNotice({
          type: 'error',
          text: (err as Error)?.message || 'No se pudieron detectar momentos clave.',
        });
      } finally {
        setZeroAiDetectBusy(false);
      }
    },
    [studioSession?.token, selectedClip]
  );

  const handleAddZeroAiHighlightToTimeline = useCallback(
    (hl: ZeroAiHighlightCandidate) => {
      if (!selectedClip) return;
      const newClip: TimelineClipItem = {
        ...selectedClip,
        uid: `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
        label: hl.label,
        inSec: hl.inSec,
        outSec: hl.outSec,
        colorGrade: hl.suggestedGrade,
        speed: 1,
      };
      commitClips((prev) => [...prev, newClip]);
      setSelectedClipUid(newClip.uid);
    },
    [selectedClip, commitClips]
  );

  const handleAddAllZeroAiHighlights = useCallback(
    (hls: ZeroAiHighlightCandidate[]) => {
      if (!selectedClip || hls.length === 0) return;
      const created: TimelineClipItem[] = hls.map((hl, i) => ({
        ...selectedClip,
        uid: `clip-${Date.now().toString(36)}-${i}-${Math.random().toString(36).slice(2, 5)}`,
        label: hl.label,
        inSec: hl.inSec,
        outSec: hl.outSec,
        colorGrade: hl.suggestedGrade,
        speed: 1,
      }));
      commitClips((prev) => [...prev, ...created]);
      setSelectedClipUid(created[0].uid);
      setStatusNotice({
        type: 'info',
        text: `${created.length} auto-clips añadidos a tu Timeline V1.`,
      });
    },
    [selectedClip, commitClips]
  );

  const handleApplyZeroAiTemplate = useCallback(
    (tpl: ZeroAiMontageTemplate) => {
      setExportSettings((prev) => ({
        ...prev,
        aspectRatio: tpl.aspectRatio,
        cropMode: tpl.cropMode,
        transition: tpl.transition,
        audioPreset: tpl.audioPreset,
        introTitleCard: prev.introTitleCard.trim() ? prev.introTitleCard : tpl.introTitleCard,
      }));
      commitClips((prev) =>
        prev.map((c, idx) => ({
          ...c,
          colorGrade: tpl.colorGrade,
          kenBurns: tpl.kenBurns,
          speed: tpl.defaultClipSpeed,
          overlayTitle: c.overlayTitle.trim() ? c.overlayTitle : `${tpl.overlayPrefix} #${idx + 1}`,
        }))
      );
      setStatusNotice({
        type: 'info',
        text: `Plantilla "${tpl.name}" aplicada (0 € sin IA).`,
      });
    },
    [commitClips]
  );

  const handleBatchExportShorts = useCallback(async () => {
    if (!studioSession?.token || clips.length === 0) return;
    setBatchShortsBusy(true);
    setBusyActionLabel('Exportando Pack de Shorts 9:16 y subiendo a Google Drive...');
    try {
      const assets = await batchExportStudioShorts(studioSession.token, {
        title: exportSettings.title || 'Pack Shorts',
        aspectRatio: '9:16',
        resolution: exportSettings.resolution,
        cropMode: 'blur_fill',
        watermark: exportSettings.watermark,
        audioPreset: exportSettings.audioPreset,
        scorebug: exportSettings.scorebug,
        clips: clips.slice(0, 6).map((c) => ({
          sourceKind: c.sourceKind,
          sourceId: c.sourceId,
          partKey: c.partKey,
          label: c.label,
          inSec: c.inSec,
          outSec: c.outSec,
          speed: c.speed,
          colorGrade: c.colorGrade,
          overlayTitle: c.overlayTitle,
          subtitleText: c.subtitleText,
          volume: c.volume,
          kenBurns: c.kenBurns,
          fadeInSec: c.fadeInSec,
          fadeOutSec: c.fadeOutSec,
        })),
      });
      await refreshWorkspace();
      void refreshDriveQuota(true);
      setStatusNotice({
        type: 'info',
        text: `Pack listo: ${assets.length} Shorts renderizados y enviados automáticamente a Google Drive.`,
      });
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: (err as Error)?.message || 'No se pudo exportar el lote de Shorts.',
      });
    } finally {
      setBatchShortsBusy(false);
      setBusyActionLabel(null);
    }
  }, [studioSession?.token, clips, exportSettings, refreshWorkspace, refreshDriveQuota]);

  const handleExportSelectedClipGif = useCallback(async () => {
    if (!studioSession?.token || !selectedClip) return null;
    setGifExportBusy(true);
    try {
      const res = await exportStudioGif(studioSession.token, {
        sourceKind: selectedClip.sourceKind,
        sourceId: selectedClip.sourceId,
        partKey: selectedClip.partKey,
        inSec: selectedClip.inSec,
        outSec: Math.min(selectedClip.outSec, selectedClip.inSec + 10),
        title: selectedClip.label,
        width: 480,
        fps: 12,
      });
      const qs = studioSession.mediaToken ? `?mt=${encodeURIComponent(studioSession.mediaToken)}` : '';
      setStatusNotice({
        type: 'info',
        text: `GIF 2-Pass creado (${formatBytesCompact(res.sizeBytes)}) y subido a Drive.`,
      });
      return { ...res, gifUrl: `${res.gifUrl}${qs}` };
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: (err as Error)?.message || 'No se pudo exportar el GIF.',
      });
      return null;
    } finally {
      setGifExportBusy(false);
    }
  }, [studioSession?.token, studioSession?.mediaToken, selectedClip]);

  const handleCaptureSnapshot = useCallback(
    async (dataUrl: string, title: string) => {
      if (!studioSession?.token) return;
      try {
        await saveStudioSnapshot(studioSession.token, { dataUrl, title });
        setStatusNotice({
          type: 'info',
          text: `Miniatura PNG descargada y respaldada en Google Drive (Miniaturas).`,
        });
      } catch {
        // local download already succeeded
      }
    },
    [studioSession?.token]
  );

  // Global Studio hotkeys: Ctrl+S (Cloud Save), M (Marker), S (Split)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSaveCloudProject();
        return;
      }
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
      if (e.key.toLowerCase() === 'm' && selectedClip) {
        handleAddMarker(currentTimeSec);
      } else if (e.key.toLowerCase() === 's' && selectedClip && !e.ctrlKey && !e.metaKey) {
        handleSplitAtPlayhead(currentTimeSec);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [handleSaveCloudProject, handleAddMarker, handleSplitAtPlayhead, selectedClip, currentTimeSec]);

  // Auth / Access Gate
  if (authLoading || authExchanging) {
    return (
      <div className="h-[100dvh] bg-[#090A0F] text-white flex items-center justify-center p-6">
        <div className="bg-[#11131C] border border-white/[0.08] rounded-xl p-6 max-w-sm w-full text-center space-y-3">
          <Clapperboard className="w-8 h-8 text-violet-400 mx-auto" />
          <p className="text-sm font-semibold">Verificando sesión de Estudio Pro...</p>
        </div>
      </div>
    );
  }

  if (!hasStudioAccess || !studioSession) {
    return (
      <div className="h-[100dvh] bg-[#090A0F] text-white flex items-center justify-center p-6">
        <div className="bg-[#11131C] border border-white/[0.08] rounded-xl p-6 max-w-md w-full space-y-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-violet-600/20 border border-violet-500/35 flex items-center justify-center">
              <Lock className="w-5 h-5 text-violet-300" />
            </div>
            <div>
              <h1 className="text-base font-bold text-white">Estudio de Vídeo Pro</h1>
              <p className="text-xs text-zinc-400">
                Acceso privado exclusivo para el creador autorizado.
              </p>
            </div>
          </div>

          {authError && (
            <div className="p-3 rounded-lg bg-red-950/40 border border-red-500/35 text-xs text-red-200">
              {authError}
            </div>
          )}

          {authUser && !authUser.isAnonymous && (
            <p className="text-xs text-zinc-400">
              Sesión actual: <span className="text-zinc-200 font-mono">{authUser.email}</span>
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {!authUser || authUser.isAnonymous ? (
              <button
                type="button"
                onClick={() => void onGoogleSignIn()}
                className="flex-1 h-10 px-4 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-semibold text-white cursor-pointer"
              >
                Iniciar sesión con Google
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void onGoogleSignOut()}
                className="flex-1 h-10 px-4 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-xs font-semibold text-white cursor-pointer"
              >
                Cambiar cuenta de Google
              </button>
            )}
            <button
              type="button"
              onClick={onExitStudio}
              className="h-10 px-4 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-200 cursor-pointer"
            >
              Volver a RiffanTV
            </button>
          </div>

          {canUseLocalPreview && (
            <div className="pt-2 border-t border-white/[0.08] flex items-center justify-between gap-2">
              <span className="text-[11px] text-zinc-400">
                Entorno preview detectado
              </span>
              <button
                type="button"
                onClick={() => {
                  setLocalPreviewActive(true);
                  setStudioSession({
                    token: '',
                    mediaToken: '',
                    email: 'preview-local@riffan.studio',
                    exp: Date.now() + 12 * 3600 * 1000,
                  });
                }}
                className="h-8 px-3 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/40 text-[11px] font-semibold text-cyan-100 cursor-pointer"
              >
                Preview Local Seguro
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="h-[100dvh] w-full bg-[#090A0F] text-zinc-100 flex flex-col overflow-hidden">
      {/* Zone 1 / 2 / 3 Top Broadcast Workstation Header */}
      <header className="shrink-0 h-13 px-2.5 sm:px-4 bg-[#11131C] border-b border-white/[0.08] flex items-center justify-between gap-1.5 sm:gap-3">
        <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onExitStudio}
            aria-label="Volver a RiffanTV"
            className="h-8 px-2 sm:px-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">RiffanTV</span>
          </button>
          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <Clapperboard className="w-4 h-4 text-violet-400 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold tracking-wide text-white whitespace-nowrap">
                <span className="sm:hidden">Estudio Pro</span>
                <span className="hidden sm:inline">ESTUDIO DE VÍDEO PRO</span>
              </p>
              <p className="text-[10px] font-mono text-zinc-400 truncate hidden md:block">
                {studioSession.email}
              </p>
            </div>
          </div>
        </div>

        {/* Center Project Controls */}
        <div className="hidden md:flex items-center gap-2">
          <input
            type="text"
            value={exportSettings.title}
            onChange={(e) => setExportSettings((s) => ({ ...s, title: e.target.value }))}
            aria-label="Nombre del proyecto"
            className="h-8 w-52 px-2.5 rounded-lg bg-[#090A0F] border border-white/[0.08] text-xs font-medium text-white outline-none focus:border-violet-500/60"
          />
          <div className="inline-flex bg-[#090A0F] p-0.5 rounded-lg border border-white/[0.08]">
            {(['16:9', '9:16', '1:1'] as const).map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() => setExportSettings((s) => ({ ...s, aspectRatio: ratio }))}
                className={`h-7 px-2 rounded text-[11px] font-mono cursor-pointer ${
                  exportSettings.aspectRatio === ratio
                    ? 'bg-violet-600 text-white font-bold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {ratio}
              </button>
            ))}
          </div>
          <span className="text-xs font-mono tabular-nums text-zinc-400 px-2">
            {formatTimecode(totalTimelineSec, false)}
          </span>
        </div>

        {/* Right Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <div className="hidden sm:inline-flex items-center bg-[#090A0F] p-0.5 rounded-lg border border-white/[0.08]">
            <button
              type="button"
              onClick={handleUndo}
              disabled={historyState.past.length === 0}
              title="Deshacer (Ctrl+Z)"
              aria-label="Deshacer"
              className="h-7 w-7 rounded text-zinc-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 flex items-center justify-center cursor-pointer disabled:cursor-default"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={historyState.future.length === 0}
              title="Rehacer (Ctrl+Y)"
              aria-label="Rehacer"
              className="h-7 w-7 rounded text-zinc-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 flex items-center justify-center cursor-pointer disabled:cursor-default"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => void handleSaveCloudProject()}
            disabled={savingProject}
            title="Guardar proyecto en Google Drive (Ctrl+S)"
            aria-label="Guardar proyecto en Google Drive"
            className="hidden sm:inline-flex h-8 px-2 rounded-lg bg-sky-600/20 hover:bg-sky-600/35 border border-sky-400/30 text-[11px] font-semibold text-sky-100 items-center gap-1 cursor-pointer disabled:opacity-45"
          >
            <Save className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Guardar</span>
          </button>
          <button
            type="button"
            onClick={() => void handleOpenCloudProjectsModal()}
            title="Abrir proyectos guardados en Google Drive"
            aria-label="Abrir proyectos de Drive"
            className="hidden sm:flex h-8 w-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 items-center justify-center cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          {driveQuota?.available && (
            <span
              title={`Google Drive: ${formatBytesCompact(driveQuota.usedBytes)} / ${formatBytesCompact(driveQuota.limitBytes)}`}
              className={`hidden xl:inline-flex items-center gap-1 h-8 px-2 rounded-lg border text-[10px] font-mono tabular-nums ${
                driveQuota.nearLimit
                  ? 'bg-amber-500/15 border-amber-400/35 text-amber-200'
                  : 'bg-sky-500/10 border-sky-400/25 text-sky-200'
              }`}
            >
              <HardDrive className="w-3 h-3" />
              <span>{driveQuota.usedPct}%</span>
            </span>
          )}
          <button
            type="button"
            onClick={() => void refreshWorkspace()}
            disabled={loadingWorkspace}
            title="Actualizar bibliotecas"
            aria-label="Actualizar bibliotecas"
            className="h-8 w-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-300 flex items-center justify-center cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingWorkspace ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            disabled={renderBusy || clips.length === 0}
            onClick={() => {
              setInspectorTab('export');
              setMobilePane('inspector');
              void handleRenderMaster();
            }}
            className="h-8 px-2.5 sm:px-3 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Exportar MP4</span>
          </button>
          {lastDraftSavedAt && (
            <span
              title="Borrador guardado automáticamente en este navegador"
              className="hidden md:inline-flex items-center gap-1 h-8 px-2 rounded-lg bg-emerald-500/10 border border-emerald-400/25 text-[11px] font-medium text-emerald-300 whitespace-nowrap"
            >
              <Check className="w-3 h-3 shrink-0" />
              <span>Guardado</span>
            </span>
          )}
          <div className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => setShowShortcutsPopover((v) => !v)}
              title="Atajos de teclado NLE"
              aria-label="Atajos de teclado NLE"
              aria-expanded={showShortcutsPopover}
              className={`h-8 w-8 rounded-lg border flex items-center justify-center cursor-pointer transition-colors ${
                showShortcutsPopover
                  ? 'bg-violet-600/25 border-violet-400/50 text-violet-200'
                  : 'bg-white/[0.05] hover:bg-white/[0.1] border-white/[0.08] text-zinc-400 hover:text-white'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" />
            </button>
            {showShortcutsPopover && (
              <div className="absolute right-0 top-10 z-50 w-64 p-3 rounded-xl bg-[#0F111A] border border-white/15 shadow-2xl space-y-2 text-[11px]">
                <div className="flex items-center justify-between border-b border-white/[0.08] pb-1.5">
                  <span className="font-bold text-white">Atajos NLE Pro</span>
                  <button
                    type="button"
                    onClick={() => setShowShortcutsPopover(false)}
                    className="text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Cerrar
                  </button>
                </div>
                <div className="space-y-1.5 text-zinc-300">
                  <div className="flex items-center justify-between gap-2">
                    <span>Play / Pausa</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px] text-white">Espacio</kbd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Retroceder / Parar / Avanzar</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px] text-white">J / K / L</kbd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Marcar Entrada / Salida</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px] text-white">I / O</kbd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Dividir / Marcador</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px] text-white">S / M</kbd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Guardar en Drive</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px] text-white">Ctrl+S</kbd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span>Deshacer / Rehacer</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px] text-white">Ctrl+Z / Y</kbd>
                  </div>
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => void onGoogleSignOut()}
            title="Cerrar sesión"
            aria-label="Cerrar sesión"
            className="h-8 w-8 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Mobile Pane Switcher */}
      <div className="lg:hidden px-3 py-1.5 bg-[#0D0F17] border-b border-white/[0.08] grid grid-cols-3 gap-1">
        {(
          [
            ['sources', 'Fuentes'],
            ['monitor', 'Monitor y Timeline'],
            ['inspector', 'Edición Pro'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setMobilePane(id)}
            className={`h-8 rounded-md text-xs font-medium cursor-pointer ${
              mobilePane === id ? 'bg-violet-600 text-white font-semibold' : 'text-zinc-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Inline Action Feedback Bar */}
      {(busyActionLabel || statusNotice) && (
        <div
          className={`shrink-0 px-3 sm:px-4 py-1.5 text-xs flex items-start justify-between gap-2.5 border-b ${
            statusNotice?.type === 'error'
              ? 'bg-red-950/50 border-red-500/35 text-red-100'
              : 'bg-violet-950/40 border-violet-500/25 text-violet-100'
          }`}
        >
          <span className="min-w-0 flex-1 break-words leading-snug">
            {busyActionLabel || statusNotice?.text}
          </span>
          {statusNotice && !busyActionLabel && (
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="shrink-0 text-[11px] opacity-75 hover:opacity-100 cursor-pointer"
            >
              Cerrar
            </button>
          )}
        </div>
      )}

      {/* Main 3-Column Workstation */}
      <main className="flex-1 min-h-0 p-2.5 sm:p-3 grid grid-cols-1 lg:grid-cols-[310px_minmax(0,1fr)_350px] gap-2.5 sm:gap-3 overflow-hidden">
        <div className={`${mobilePane === 'sources' ? 'flex' : 'hidden'} lg:flex flex-col min-h-0`}>
          <StudioSourceBrowser
            workspace={workspace}
            mediaToken={studioSession.mediaToken}
            studioToken={studioSession.token}
            busyActionLabel={busyActionLabel}
            buildStudioAssetUrl={(assetId, kind) => buildAssetUrl(assetId, kind)}
            onAddClipToTimeline={handleAddClipToTimeline}
            onAttachAudioTrack={(asset) => {
              setExportSettings((prev) => ({ ...prev, audioTrackAssetId: asset.id }));
              setStatusNotice({ type: 'info', text: `Audio A1 asignado: ${asset.title}` });
            }}
            onPreviewAsset={(opts) => {
              setPreviewAsset(opts);
              setMonitorMode('timeline');
              setMobilePane('monitor');
            }}
            onLoadLiveMonitor={(source) => {
              const reqId = ++liveResolveSeqRef.current;
              setLiveResolveError(null);
              setLiveSource(source);
              setMonitorMode('live');
              setMobilePane('monitor');

              const raw = String(source.streamUrl || '').trim();
              const alreadyPlayable =
                /^\/api\/(?:hls-proxy|dvb-live|iptv\/live|providers\/live|belix\/stream|vod-manifest|studio\/media)\b/i.test(
                  raw
                ) || /^https?:\/\/[^?#]+\.(?:m3u8|mp4|m4v|webm|mov)(?:[?#].*)?$/i.test(raw);

              if (alreadyPlayable && (!source.tracks || source.tracks.length <= 1)) {
                setLiveResolving(false);
                return;
              }

              if (!studioSession?.token) return;
              setLiveResolving(true);
              void resolveStudioLiveStream(studioSession.token, {
                streamUrl: source.streamUrl,
                resolverType: source.resolverType,
                title: source.title,
                channelName: source.channelName,
                preferLang: 'ES',
                tracks: source.tracks,
              })
                .then((resolved) => {
                  if (reqId !== liveResolveSeqRef.current) return;
                  setLiveSource((prev) =>
                    prev
                      ? {
                          ...prev,
                          streamUrl: resolved.streamUrl,
                          backupStreamUrl: resolved.backupStreamUrl || null,
                          streamMode: resolved.mode,
                        }
                      : prev
                  );
                })
                .catch((err) => {
                  if (reqId !== liveResolveSeqRef.current) return;
                  setLiveResolveError(
                    (err as Error)?.message || 'No se pudo conectar con la señal en directo.'
                  );
                })
                .finally(() => {
                  if (reqId === liveResolveSeqRef.current) {
                    setLiveResolving(false);
                  }
                });
            }}
            onNotifyError={(msg) => setStatusNotice({ type: 'error', text: msg })}
            onStartLiveRecord={(source) => void handleStartRecording(source)}
            onCaptureLiveMoment={(source) => void handleCaptureMoment(source)}
            onSelectVodForRecap={(item: CatalogMovie, streamUrl?: string, runtimeMin?: number) => {
              const norm = (v?: string) => String(v || '').trim().toLowerCase();
              const itemTitleNorm = norm(item.title);
              const liveTitleNorm = norm(liveSource?.title);
              const matchingLiveUrl =
                liveSource?.streamUrl &&
                liveTitleNorm &&
                itemTitleNorm &&
                (liveTitleNorm === itemTitleNorm ||
                  liveTitleNorm.startsWith(`${itemTitleNorm} ·`) ||
                  liveTitleNorm.includes(itemTitleNorm))
                  ? liveSource.streamUrl
                  : undefined;

              setVodRecapSeed((prev) => {
                const samePrev =
                  Boolean(prev) &&
                  ((item.tmdbId && prev?.tmdbId === item.tmdbId) ||
                    (itemTitleNorm && norm(prev?.title) === itemTitleNorm));
                return {
                  tmdbId: item.tmdbId,
                  title: item.title,
                  origTitle: item.originalTitle,
                  year: item.year,
                  poster: item.poster,
                  runtimeMin: runtimeMin ?? (samePrev ? prev?.runtimeMin : undefined),
                  movidyUrl: item.movidyUrl,
                  gnulaUrl: item.gnulaUrl,
                  vestUrl: item.vestUrl,
                  directUrl:
                    streamUrl ||
                    item.directPlaybackUrl ||
                    matchingLiveUrl ||
                    (samePrev ? prev?.directUrl : undefined),
                };
              });
              setInspectorTab('recaps');
              setMobilePane('inspector');
            }}
            onSyncVodSeedFromMonitor={(item: CatalogMovie, streamUrl?: string, runtimeMin?: number) => {
              setVodRecapSeed({
                tmdbId: item.tmdbId,
                title: item.title,
                origTitle: item.originalTitle,
                year: item.year,
                poster: item.poster,
                runtimeMin,
                movidyUrl: item.movidyUrl,
                gnulaUrl: item.gnulaUrl,
                vestUrl: item.vestUrl,
                directUrl: streamUrl || item.directPlaybackUrl,
              });
            }}
            onSelectMatchForRecap={(opts) => {
              setMatchRecapSeed(opts);
              setInspectorTab('recaps');
              setMobilePane('inspector');
            }}
            onImportVodClipToTimeline={handleImportVodClipToTimeline}
            onUploadFile={handleUploadFile}
            onDeleteStudioAsset={async (assetId) => {
              await deleteStudioMediaAsset(studioSession.token, assetId);
              await refreshWorkspace();
            }}
          />
        </div>

        <div
          className={`${
            mobilePane === 'monitor' ? 'flex' : 'hidden'
          } lg:flex flex-col gap-2.5 min-h-0 overflow-y-auto custom-scrollbar`}
        >
          <StudioProgramMonitor
            aspectRatio={exportSettings.aspectRatio}
            selectedClip={selectedClip}
            previewAsset={previewAsset}
            liveSource={liveSource}
            resolvingLive={liveResolving}
            liveResolveError={liveResolveError}
            monitorMode={monitorMode}
            onChangeMonitorMode={setMonitorMode}
            activeRecordings={workspace?.recordings || []}
            currentTimeSec={currentTimeSec}
            onTimeUpdateSec={setCurrentTimeSec}
            onMarkIn={handleMarkIn}
            onMarkOut={handleMarkOut}
            onSplitAtPlayhead={handleSplitAtPlayhead}
            onStartRecordingFromLive={(src) => void handleStartRecording(src)}
            onStopRecording={(recId) => void handleStopRecording(recId)}
            onCaptureMomentFromLive={(src) => void handleCaptureMoment(src)}
            onImportVodSceneFromLive={handleImportVodSceneFromLive}
            bgmAudioUrl={bgmAudioUrl}
            audioMixVolume={exportSettings.audioMixVolume}
            seekRequest={seekRequest}
            onClipEndedAdvance={handleClipEndedAdvance}
            cropMode={exportSettings.cropMode}
            scorebug={exportSettings.scorebug}
            onCaptureSnapshot={handleCaptureSnapshot}
            studioToken={studioSession.token}
            onBroadcastAssetCreated={(_asset, notice) => {
              void refreshWorkspace();
              setStatusNotice({ type: 'info', text: notice });
            }}
          />

          <StudioTimelineDock
            clips={clips}
            selectedClipUid={selectedClipUid}
            audioTrackAsset={attachedAudioAsset}
            audioMixVolume={exportSettings.audioMixVolume}
            currentTimeSec={currentTimeSec}
            markers={markers}
            onSelectClip={(uid) => {
              setSelectedClipUid(uid);
              setPreviewAsset(null);
              setMonitorMode('timeline');
            }}
            onMoveClip={(uid, dir) => {
              commitClips((prev) => {
                const idx = prev.findIndex((c) => c.uid === uid);
                const next = idx + dir;
                if (idx < 0 || next < 0 || next >= prev.length) return prev;
                const copy = [...prev];
                const [item] = copy.splice(idx, 1);
                copy.splice(next, 0, item);
                return copy;
              });
            }}
            onDuplicateClip={(uid) => {
              commitClips((prev) => {
                const idx = prev.findIndex((c) => c.uid === uid);
                if (idx < 0) return prev;
                const dup: TimelineClipItem = {
                  ...prev[idx],
                  uid: `clip-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
                  label: `${prev[idx].label} (Copia)`,
                };
                return [...prev.slice(0, idx + 1), dup, ...prev.slice(idx + 1)];
              });
            }}
            onRemoveClip={(uid) => {
              commitClips((prev) => {
                const next = prev.filter((c) => c.uid !== uid);
                if (selectedClipUid === uid) {
                  setSelectedClipUid(next[0]?.uid || null);
                }
                return next;
              });
            }}
            onAnalyzeClip={(clip) => void handleAnalyzeClip(clip)}
            onUpdateClipTrim={(uid, patch) => {
              commitClips((prev) =>
                prev.map((c) => (c.uid === uid ? { ...c, ...patch } : c))
              );
            }}
            onClearAudioTrack={() =>
              setExportSettings((prev) => ({ ...prev, audioTrackAssetId: '' }))
            }
            missingAssetIds={missingAssetIds}
            onSeekToTime={(sec) =>
              setSeekRequest((prev) => ({ sec, seq: (prev?.seq || 0) + 1 }))
            }
            onSplitAtPlayhead={handleSplitAtPlayhead}
            onInsertInstantReplay={handleInsertInstantReplay}
            onAddMarker={(sec) => handleAddMarker(sec)}
            onRemoveMarker={(id) => setMarkers((prev) => prev.filter((m) => m.id !== id))}
          />
        </div>

        <div className={`${mobilePane === 'inspector' ? 'flex' : 'hidden'} lg:flex flex-col min-h-0`}>
          <StudioInspectorAndRecaps
            activeTab={inspectorTab}
            onChangeTab={setInspectorTab}
            selectedClip={selectedClip}
            studioToken={studioSession.token}
            onBroadcastAssetCreated={(_asset, notice) => {
              void refreshWorkspace();
              setStatusNotice({ type: 'info', text: notice });
            }}
            clipsCount={clips.length}
            totalTimelineSec={totalTimelineSec}
            onUpdateSelectedClip={handleUpdateSelectedClip}
            onApplyGradeToAllClips={(grade: StudioColorGrade) =>
              commitClips((prev) => prev.map((c) => ({ ...c, colorGrade: grade })))
            }
            zeroAiHighlights={zeroAiHighlights}
            zeroAiDetectBusy={zeroAiDetectBusy}
            onDetectZeroAiHighlights={handleDetectZeroAiHighlights}
            onAddZeroAiHighlightToTimeline={handleAddZeroAiHighlightToTimeline}
            onAddAllZeroAiHighlights={handleAddAllZeroAiHighlights}
            onApplyZeroAiTemplate={handleApplyZeroAiTemplate}
            onSeekToTime={(sec) =>
              setSeekRequest((prev) => ({ sec, seq: (prev?.seq || 0) + 1 }))
            }
            onAddBeatMarkers={(beats, bpm) => {
              const step = Math.max(1, Math.floor(beats.length / 12));
              const picked = beats.filter((_, idx) => idx % step === 0).slice(0, 12);
              setMarkers((prev) => [
                ...prev,
                ...picked.map((t, i) => ({
                  id: `beat_${Date.now().toString(36)}_${i}`,
                  timeSec: t,
                  label: `Beat ${i + 1} (${bpm})`,
                  color: 'emerald' as const,
                })),
              ].slice(0, 32));
              setStatusNotice({
                type: 'info',
                text: `Ritmo detectado: ${bpm} BPM · ${picked.length} marcadores de beat añadidos al Timeline.`,
              });
            }}
            onUploadVoiceRecording={handleUploadFile}
            onBatchExportShorts={handleBatchExportShorts}
            batchShortsBusy={batchShortsBusy}
            onExportSelectedClipGif={handleExportSelectedClipGif}
            gifExportBusy={gifExportBusy}
            driveQuota={driveQuota}
            onRefreshDriveQuota={() => refreshDriveQuota(true)}
            onSaveCloudProject={handleSaveCloudProject}
            onOpenCloudProjects={() => void handleOpenCloudProjectsModal()}
            savingProject={savingProject}
            aiPlan={aiPlan}
            aiLoading={aiLoading}
            aiSeedTitle={vodRecapSeed?.title || liveSource?.title || selectedClip?.label || ''}
            onGenerateAiDirector={async (opts) => {
              setAiLoading(true);
              setStatusNotice(null);
              try {
                const plan = await generateAiDirectorScript(studioSession.token, {
                  ...opts,
                  aspectRatio: exportSettings.aspectRatio,
                  referenceTitle:
                    vodRecapSeed?.title || liveSource?.title || selectedClip?.label || undefined,
                });
                setAiPlan(plan);
              } catch (err) {
                setStatusNotice({
                  type: 'error',
                  text: (err as Error)?.message || 'No se pudo generar el guion IA.',
                });
              } finally {
                setAiLoading(false);
              }
            }}
            onApplyAiPlanToTimeline={(plan, opts) => {
              const preserveManual = Boolean(opts?.preserveManualText);
              setExportSettings((prev) => ({
                ...prev,
                title: plan.projectTitle || prev.title,
                introTitleCard:
                  preserveManual && prev.introTitleCard.trim()
                    ? prev.introTitleCard
                    : plan.introTitleCard || prev.introTitleCard,
                transition: plan.recommendedTransition || prev.transition,
              }));
              setClips((prev) =>
                prev.map((clip, i) => {
                  const sc = plan.scenes[i % plan.scenes.length];
                  if (!sc) return clip;
                  return {
                    ...clip,
                    overlayTitle:
                      preserveManual && clip.overlayTitle.trim()
                        ? clip.overlayTitle
                        : sc.overlayTitle,
                    subtitleText:
                      preserveManual && clip.subtitleText.trim()
                        ? clip.subtitleText
                        : sc.subtitleLine,
                    speed: sc.suggestedSpeed,
                    colorGrade: sc.colorGrade,
                  };
                })
              );
              setStatusNotice({
                type: 'info',
                text: 'Guion IA aplicado a los clips de tu línea de tiempo.',
              });
            }}
            aiVoiceoverBusy={aiVoiceoverBusy}
            onSynthesizeAiVoiceover={async (text, title) => {
              setAiVoiceoverBusy(true);
              setStatusNotice(null);
              try {
                const audioAsset = await synthesizeAiDirectorVoiceover(studioSession.token, {
                  text,
                  title,
                });
                setExportSettings((prev) => ({
                  ...prev,
                  audioTrackAssetId: audioAsset.id,
                  audioMixVolume: Math.max(prev.audioMixVolume, 0.75),
                }));
                await refreshWorkspace();
                setStatusNotice({
                  type: 'info',
                  text: `Locución IA generada y asignada a A1: ${audioAsset.title}`,
                });
              } catch (err) {
                setStatusNotice({
                  type: 'error',
                  text: (err as Error)?.message || 'No se pudo sintetizar la locución IA.',
                });
              } finally {
                setAiVoiceoverBusy(false);
              }
            }}
            vodRecapSeed={vodRecapSeed}
            activeMonitorLiveSource={liveSource}
            hasMissingClips={missingAssetIds.size > 0}
            activeMovieRecapJob={activeMovieRecapJob}
            onLaunchMovieRecap={async (opts) => {
              setStatusNotice(null);
              try {
                const res = await launchStudioMovieRecap(studioSession.token, opts);
                attachRecapSubscription(res.job);
              } catch (err) {
                setStatusNotice({
                  type: 'error',
                  text: (err as Error)?.message || 'No se pudo iniciar el resumen IA.',
                });
              }
            }}
            onCancelMovieRecap={async (jobId) => {
              const cancelled = await useDriveStore.getState().cancelMovieRecap(jobId);
              if (cancelled) {
                setActiveMovieRecapJob(cancelled);
              }
            }}
            onAddMovieRecapMasterToTimeline={(job) => {
              if (!job.masterUrl) return;
              handleAddClipToTimeline({
                sourceKind: 'movie_recap',
                sourceId: job.id,
                partKey: 'master',
                label: `Resumen ${job.title}`,
                durationSec: job.masterDurationSec || job.totalTargetSec || 60,
                previewVideoUrl: job.masterUrl,
                posterUrl: job.posterUrl,
              });
            }}
            matchRecapSeed={matchRecapSeed}
            matchRecapBusy={matchRecapBusy}
            onLaunchMatchRecap={async (opts) => {
              setMatchRecapBusy(true);
              setStatusNotice(null);
              try {
                const res = await launchStudioMatchRecap(studioSession.token, opts);
                await refreshWorkspace();
                handleAddClipToTimeline({
                  sourceKind: 'match_recap',
                  sourceId: res.recap.id,
                  label: res.recap.title,
                  durationSec: res.recap.durationSec,
                  previewVideoUrl: res.recap.videoUrl,
                  posterUrl: res.recap.posterUrl,
                });
                setStatusNotice({
                  type: 'info',
                  text: `Resumen de partido compilado y cargado en Timeline.`,
                });
              } catch (err) {
                setStatusNotice({
                  type: 'error',
                  text: (err as Error)?.message || 'No se pudo compilar el resumen del partido.',
                });
              } finally {
                setMatchRecapBusy(false);
              }
            }}
            exportSettings={exportSettings}
            onUpdateExportSettings={(patch) =>
              setExportSettings((prev) => ({ ...prev, ...patch }))
            }
            audioAssets={audioAssets}
            renderBusy={renderBusy}
            renderProgress={renderProgress}
            lastExportedAsset={lastExportedAsset}
            onRenderMaster={handleRenderMaster}
            buildAssetUrl={buildAssetUrl}
            publishedShareUrl={publishedShareUrl}
            onPublishShareLink={async (asset) => {
              const res = await publishStudioAssetShare(
                studioSession.token,
                asset.id,
                asset.title
              );
              const full =
                typeof window !== 'undefined'
                  ? `${window.location.origin}${res.sharePath}`
                  : res.sharePath;
              setPublishedShareUrl(full);
              try {
                await navigator.clipboard.writeText(full);
              } catch {
                // ignore clipboard failure
              }
            }}
            onUploadAssetToDrive={async (asset) => {
              const videoUrl = buildAssetUrl(asset.id, 'video', false);
              const ok = await useDriveStore.getState().uploadUrlToDrive({
                videoUrl,
                title: asset.title,
                fileName: asset.fileName,
                folderKind:
                  asset.kind === 'goal_capture'
                    ? 'goals'
                    : asset.category?.toLowerCase().includes('cine') ||
                        asset.category?.toLowerCase().includes('serie')
                      ? 'movie_recaps'
                      : 'match_recaps',
                riffanRefId: `studio_${asset.id}`,
              });
              if (ok) {
                setStatusNotice({
                  type: 'info',
                  text: `"${asset.title}" guardado en tu Google Drive.`,
                });
              }
            }}
          />
        </div>
      </main>

      {/* Google Drive Cloud Projects Modal */}
      {showProjectsModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl bg-[#11131C] border border-white/15 shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-sky-400" />
                <h3 className="text-sm font-bold text-white">Proyectos en Google Drive</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowProjectsModal(false)}
                className="text-zinc-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 max-h-80 overflow-y-auto space-y-2 custom-scrollbar">
              {loadingProjects ? (
                <p className="text-xs text-zinc-400 text-center py-6">Cargando proyectos de Drive...</p>
              ) : cloudProjects.length === 0 ? (
                <p className="text-xs text-zinc-400 text-center py-6">
                  Aún no hay proyectos guardados. Pulsa Guardar (Ctrl+S) para subir tu proyecto actual a Google Drive.
                </p>
              ) : (
                cloudProjects.map((proj) => (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => void handleLoadCloudProject(proj)}
                    className="w-full p-2.5 rounded-lg bg-[#090A0F] hover:bg-violet-600/20 border border-white/[0.08] hover:border-violet-400/50 text-left flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{proj.name}</p>
                      <p className="text-[10px] font-mono text-zinc-400">
                        {new Date(proj.updatedAt).toLocaleString()}
                      </p>
                    </div>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                        proj.source === 'drive'
                          ? 'bg-sky-500/20 text-sky-300'
                          : 'bg-zinc-700 text-zinc-300'
                      }`}
                    >
                      {proj.source === 'drive' ? 'Drive' : 'Local'}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
