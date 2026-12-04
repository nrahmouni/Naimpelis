import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  Clapperboard,
  Download,
  Lock,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import { isCreatorStudioOwner } from '../../shared/adminAccess';
import { useDriveStore, type MovieRecapJobClient } from '../../store/useDriveStore';
import type { CatalogMovie } from '../../types';
import { StudioSourceBrowser } from './StudioSourceBrowser';
import { StudioProgramMonitor } from './StudioProgramMonitor';
import { StudioTimelineDock } from './StudioTimelineDock';
import {
  StudioInspectorAndRecaps,
  type InspectorTab,
} from './StudioInspectorAndRecaps';
import {
  analyzeStudioClip,
  buildStudioMediaUrl,
  captureLiveMoment,
  deleteStudioMediaAsset,
  exchangeStudioSession,
  fetchActiveRecordings,
  fetchStudioBootstrap,
  generateAiDirectorScript,
  launchStudioMatchRecap,
  launchStudioMovieRecap,
  publishStudioAssetShare,
  registerStudioTokenRefresher,
  renderStudioProject,
  resolveStudioLiveStream,
  startStudioRecording,
  stopStudioRecording,
  synthesizeAiDirectorVoiceover,
  uploadStudioMediaFile,
  type StudioAuthSession,
} from './studioApi';
import {
  formatTimecode,
  getClipTrimmedDuration,
  type AiDirectorPlan,
  type MonitorLiveSource,
  type StudioAsset,
  type StudioBootstrapResponse,
  type StudioClipSourceKind,
  type StudioColorGrade,
  type StudioExportSettings,
  type TimelineClipItem,
  type VodRecapSeed,
} from './studioTypes';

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
  const [authError, setAuthError] = useState<string | null>(null);
  const [authExchanging, setAuthExchanging] = useState(false);

  const [workspace, setWorkspace] = useState<StudioBootstrapResponse | null>(null);
  const [loadingWorkspace, setLoadingWorkspace] = useState(false);
  const [statusNotice, setStatusNotice] = useState<{ type: 'info' | 'error'; text: string } | null>(
    null
  );
  const [busyActionLabel, setBusyActionLabel] = useState<string | null>(null);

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
  });
  const [renderBusy, setRenderBusy] = useState(false);
  const [lastExportedAsset, setLastExportedAsset] = useState<StudioAsset | null>(null);
  const [publishedShareUrl, setPublishedShareUrl] = useState<string | null>(null);

  const isOwner = Boolean(authUser && !authUser.isAnonymous && isCreatorStudioOwner(authUser.email));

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
      setStudioSession(null);
      setWorkspace(null);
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
  }, [authLoading, authUser]);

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
    const tk = tokenOverride || studioSession?.token;
    if (!tk) return;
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

  useEffect(() => {
    if (studioSession?.token) {
      void refreshWorkspace(studioSession.token);
    }
  }, [studioSession?.token, refreshWorkspace]);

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
      setClips((prev) => [...prev, newClip]);
      setSelectedClipUid(uid);
      setPreviewAsset(null);
      setMonitorMode('timeline');
      setMobilePane('monitor');
    },
    []
  );

  const handleUpdateSelectedClip = useCallback(
    (patch: Partial<TimelineClipItem>) => {
      if (!selectedClipUid) return;
      setClips((prev) =>
        prev.map((c) => (c.uid === selectedClipUid ? { ...c, ...patch } : c))
      );
    },
    [selectedClipUid]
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
      setClips((prev) => {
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
    [selectedClip]
  );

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

  const handleRenderMaster = useCallback(async () => {
    if (!studioSession?.token || clips.length === 0) return;
    setRenderBusy(true);
    setStatusNotice(null);
    setPublishedShareUrl(null);
    try {
      const exported = await renderStudioProject(studioSession.token, {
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
        })),
      });
      setLastExportedAsset(exported);
      setPreviewAsset({
        label: exported.title,
        videoUrl: buildAssetUrl(exported.id, 'video'),
        posterUrl: exported.hasPoster ? buildAssetUrl(exported.id, 'poster') : undefined,
        durationSec: exported.durationSec,
      });
      setMonitorMode('timeline');
      await refreshWorkspace();
      setStatusNotice({
        type: 'info',
        text: `Master MP4 exportado (${formatTimecode(exported.durationSec, false)}) y guardado en Biblioteca.`,
      });
    } catch (err) {
      setStatusNotice({
        type: 'error',
        text: (err as Error)?.message || 'No se pudo renderizar el proyecto MP4.',
      });
    } finally {
      setRenderBusy(false);
    }
  }, [studioSession?.token, clips, exportSettings, buildAssetUrl, refreshWorkspace]);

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

  if (!isOwner || !studioSession) {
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
            ['inspector', 'Edición / IA'],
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
            bgmAudioUrl={bgmAudioUrl}
            audioMixVolume={exportSettings.audioMixVolume}
            seekRequest={seekRequest}
            onClipEndedAdvance={handleClipEndedAdvance}
          />

          <StudioTimelineDock
            clips={clips}
            selectedClipUid={selectedClipUid}
            audioTrackAsset={attachedAudioAsset}
            audioMixVolume={exportSettings.audioMixVolume}
            currentTimeSec={currentTimeSec}
            onSelectClip={(uid) => {
              setSelectedClipUid(uid);
              setPreviewAsset(null);
              setMonitorMode('timeline');
            }}
            onMoveClip={(uid, dir) => {
              setClips((prev) => {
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
              setClips((prev) => {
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
              setClips((prev) => {
                const next = prev.filter((c) => c.uid !== uid);
                if (selectedClipUid === uid) {
                  setSelectedClipUid(next[0]?.uid || null);
                }
                return next;
              });
            }}
            onAnalyzeClip={(clip) => void handleAnalyzeClip(clip)}
            onUpdateClipTrim={(uid, patch) => {
              setClips((prev) =>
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
          />
        </div>

        <div className={`${mobilePane === 'inspector' ? 'flex' : 'hidden'} lg:flex flex-col min-h-0`}>
          <StudioInspectorAndRecaps
            activeTab={inspectorTab}
            onChangeTab={setInspectorTab}
            selectedClip={selectedClip}
            clipsCount={clips.length}
            onUpdateSelectedClip={handleUpdateSelectedClip}
            onApplyGradeToAllClips={(grade: StudioColorGrade) =>
              setClips((prev) => prev.map((c) => ({ ...c, colorGrade: grade })))
            }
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
    </div>
  );
};
