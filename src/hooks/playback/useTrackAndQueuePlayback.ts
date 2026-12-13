import { socketService } from '../../services/socket';
import { playCinemaSound, triggerHaptic } from '../../utils/haptics';
import { sanitizeItemKey } from '../../utils/storage';
import { isAbortError } from '../../utils/appSessionHelpers';
import { safeFetchJson } from '../../utils/safeFetchJson';
import type {
  CatalogMovie,
  MultiScreenSourceInput,
  PlaybackEngineMode,
  RoomQueueItem,
  SecondaryStreamState,
  SportsMatch,
  StreamTrack,
  VideoState,
  WatchHistoryItem,
  YouTubeSearchItem,
} from '../../types';
import type { PlaybackCoreContext } from './playbackTypes';
import {
  extractLiveProviderGroup,
  pickBestCleanSatelliteTrackIndex,
} from '../../components/player/hlsHealthWatchdog';
import { extractTrackHostKey } from '../../utils/customTdtSources';
import { isGoogleTvEnvironment } from '../../utils/tvSpatialNav';
import { recordTvTrackFailure } from '../../utils/tvTrackPreferences';
import {
  getFailureStreamKey,
  normalizeFailureTrackUrl,
  pickNextVodBackupTrackIndex,
} from '../../utils/playbackFailureState';
import {
  extractLiveStreamWithFallbacks,
  inferResolverType,
  MAX_SECONDARY_STREAMS,
  removeSecondaryStreamAt,
  upsertSecondaryStreamList,
} from './multiScreenHelpers';
import {
  normalizeAndValidateVideoSource,
  resolvePlaybackModeFromTrack,
  toHttpsSafeLiveStreamUrl,
} from '../../utils/videoPlaybackStateMachine';

const failedRuntimeUrlsByStream = new Map<string, Map<string, number>>();
const LIVE_TRACK_FAILURE_COOLDOWN_MS = 30_000;

interface TrackQueueDeps {
  handlePlayYouTubeVideo: (item: YouTubeSearchItem) => void;
  handleReplayHistoryItem: (item: WatchHistoryItem, forceRestart?: boolean) => Promise<void>;
  handlePlayMovie: (
    movie: CatalogMovie,
    preferLang?: string,
    startOrOpts?: number | { startAtSec?: number; forceSpanish?: boolean }
  ) => Promise<void>;
  handlePlaySportsMatch: (
    match: SportsMatch,
    channelIndex: number,
    failedIndices?: Set<number>,
    activeExtraction?: { reqSeq: number; signal: AbortSignal },
    allowSameMatchMirrorFallback?: boolean,
    preferExplicitSignal?: boolean
  ) => Promise<void>;
}

export function createTrackAndQueuePlaybackHandlers(
  ctx: PlaybackCoreContext,
  deps: TrackQueueDeps
) {
  const {
    opts,
    extractionReqSeqRef,
    multiPresetAbortRef,
    secondaryExtractAbortRef,
    beginMediaExtraction,
    clearExtractionSnapshot,
    showLanguageNotice,
    setExtractionLabel,
    setExtractionError,
    setLoadingItemId,
    commitVideoStateSync,
  } = ctx;

  const {
    sessionMode,
    profileName,
    canChangeMedia,
    hostId,
    participants,
    isNestedSandboxFrame,
    cloudState,
    videoState,
    setVideoState,
    videoStateUrlRef,
    setIsExtracting,
    isExtractingRef,
    setActiveSportsMatch,
    setActiveMatchDetails,
    setActiveMovieContext,
    secondaryStreams,
    setSecondaryStreams,
    activeAudioSlot,
    setActiveAudioSlot,
    setIsPlayerClosedLocally,
    setIsPlayerMinimized,
    showHostLockNotice,
    scrollDesktopToPlayer,
  } = opts;

  const resolveTrackPlaybackMode = (
    track: StreamTrack,
    fallbackMode: PlaybackEngineMode
  ): PlaybackEngineMode => {
    const resolved = resolvePlaybackModeFromTrack(track, fallbackMode);
    if (resolved === 'idle' || resolved === 'embed' || resolved === 'youtube' || resolved === 'direct' || resolved === 'hls' || resolved === 'cloud') {
      return resolved;
    }
    return fallbackMode || 'hls';
  };

  const handleSelectTrack = async (
    trackIndex: number,
    resumeTimeSec: number,
    selectOpts?: { isAutoFailover?: boolean; skipPreProbe?: boolean }
  ): Promise<boolean> => {
    if (!canChangeMedia) {
      showHostLockNotice(participants.find((p) => p.id === hostId)?.name);
      return false;
    }
    const targetTrack = videoState.tracks[trackIndex];
    if (!targetTrack) return false;

    if (targetTrack.resolverType === 'cloud_browser' && targetTrack.sourceUrl) {
      if (sessionMode === 'solo') {
        setExtractionError('El navegador Cloud HD requiere modo sala. Pulsa «Ver con amigos».');
        return false;
      }
      socketService.startCloudBrowser(targetTrack.sourceUrl, profileName);
      return true;
    }

    const resumeAt = videoState.isLive ? 0 : resumeTimeSec;

    const isInstantLiveTrack =
      videoState.isLive &&
      Boolean(
        targetTrack.sourceUrl &&
          (/^\/api\/(?:providers\/(?:live|stream)|belix\/stream|xtream\/stream|iptv\/live|dvb-live|hls-proxy|futbolvivo\/live|stream\b)/i.test(
            targetTrack.sourceUrl
          ) ||
            /(\.m3u8|\.mp4)(\?|$)/i.test(targetTrack.sourceUrl))
      );

    if (targetTrack.resolvedStreamUrl || isInstantLiveTrack) {
      const nextMode = resolveTrackPlaybackMode(targetTrack, videoState.mode);
      const urlCheck = normalizeAndValidateVideoSource(
        targetTrack.resolvedStreamUrl || targetTrack.sourceUrl,
        nextMode
      );
      if (urlCheck.valid && urlCheck.normalizedUrl) {
        const isAutoFailover = Boolean(selectOpts?.isAutoFailover);
        const baseTrackUrl =
          videoState.isLive && nextMode === 'hls'
            ? toHttpsSafeLiveStreamUrl(urlCheck.normalizedUrl)
            : urlCheck.normalizedUrl;
        // When the user manually selects a live provider signal from the dropdown, append manual=1
        // so the backend tries THAT exact provider/stream directly without silently substituting another provider.
        const chosenTrackUrl =
          !isAutoFailover &&
          videoState.isLive &&
          /^\/api\/providers\/live\//i.test(baseTrackUrl) &&
          !/[?&]manual=1(?:&|$)/i.test(baseTrackUrl)
            ? `${baseTrackUrl}${baseTrackUrl.includes('?') ? '&' : '?'}manual=1`
            : baseTrackUrl;

        if (!isAutoFailover) {
          const failureKey = getFailureStreamKey({
            isLive: videoState.isLive,
            title: videoState.title,
            season:
              typeof videoState.seriesMeta?.season === 'number'
                ? videoState.seriesMeta.season
                : undefined,
            episode:
              typeof videoState.seriesMeta?.episode === 'number'
                ? videoState.seriesMeta.episode
                : undefined,
            tracks: videoState.tracks,
            rawSourceUrl: videoState.rawSourceUrl,
          });
          const existingFailedMap = failedRuntimeUrlsByStream.get(failureKey);
          if (existingFailedMap) {
            existingFailedMap.delete(normalizeFailureTrackUrl(targetTrack.sourceUrl));
            if (targetTrack.resolvedStreamUrl) {
              existingFailedMap.delete(normalizeFailureTrackUrl(targetTrack.resolvedStreamUrl));
            }
            existingFailedMap.delete(normalizeFailureTrackUrl(chosenTrackUrl));
          }
        }

        const { reqSeq, signal } = beginMediaExtraction();
        const shouldProbeLivePlaylist =
          isAutoFailover &&
          !selectOpts?.skipPreProbe &&
          videoState.isLive &&
          /^\/api\/(?:providers\/live|iptv\/live|belix\/stream|hls-proxy|futbolvivo\/live)\b/i.test(
            chosenTrackUrl
          );

        if (shouldProbeLivePlaylist) {
          showLanguageNotice({
            type: 'connecting',
            title: `⏳ Comprobando señal: ${targetTrack.label}`,
            subtitle: 'Verificando que esté activa antes de cambiar...',
          });
          let probeOk = false;
          let probeStatus = 0;
          try {
            const timeoutCtrl = new AbortController();
            const timer = setTimeout(() => timeoutCtrl.abort(), 3_000);
            signal.addEventListener('abort', () => timeoutCtrl.abort(), { once: true });
            try {
              const probeRes = await fetch(chosenTrackUrl, { signal: timeoutCtrl.signal });
              probeStatus = probeRes.status;
              if (probeRes.ok) {
                const body = await probeRes.text();
                probeOk = body.includes('#EXTM3U') && !/<!doctype|<html\b/i.test(body);
              }
            } finally {
              clearTimeout(timer);
            }
          } catch {
            probeOk = false;
          }
          if (reqSeq !== extractionReqSeqRef.current) return false;
          if (!probeOk) {
            isExtractingRef.current = false;
            setIsExtracting(false);
            if (!selectOpts?.isAutoFailover) {
              const isBusySingleSlot =
                probeStatus === 424 ||
                probeStatus === 502 ||
                probeStatus === 503 ||
                /sult[\s-]*vo/i.test(targetTrack.label);
              showLanguageNotice({
                type: 'warning',
                title: isBusySingleSlot
                  ? `⚠️ Señal ocupada o sin emisión: ${targetTrack.label}`
                  : `⚠️ Señal inactiva ahora mismo: ${targetTrack.label}`,
                subtitle: isBusySingleSlot
                  ? 'Este servidor tiene el límite de conexiones lleno o está caído. Probando alternativa...'
                  : 'No responde en origen ahora mismo. Probando siguiente servidor...',
              });
            }
            return false;
          }
        }

        isExtractingRef.current = false;
        setIsExtracting(false);
        const instantState: VideoState = {
          ...videoState,
          mode: nextMode,
          url: chosenTrackUrl,
          rawSourceUrl: targetTrack.sourceUrl,
          subtitle: targetTrack.label,
          currentTime: resumeAt,
          isPlaying: true,
          activeTrackIndex: trackIndex,
          manualTrackSelectedAt: isAutoFailover ? undefined : Date.now(),
          lastUpdated: Date.now(),
          updatedBy: profileName,
        };
        videoStateUrlRef.current = instantState.url;
        setVideoState(instantState);
        commitVideoStateSync('change_url', instantState);
        showLanguageNotice({
          type: 'connecting',
          title: `⏳ Conectando fuente: ${targetTrack.label}`,
          subtitle:
            resumeAt > 3 && (nextMode === 'hls' || nextMode === 'direct')
              ? `Sincronizando en el segundo (${Math.floor(resumeAt / 60)}:${String(
                  Math.floor(resumeAt % 60)
                ).padStart(2, '0')})...`
              : !isAutoFailover && videoState.isLive
              ? 'Probando señal seleccionada directamente...'
              : 'Cargando señal HD...',
        });
        return true;
      }
    }

    const { reqSeq, signal } = beginMediaExtraction();
    setIsExtracting(true);
    isExtractingRef.current = true;
    setExtractionError(null);
    setExtractionLabel(
      videoState.isLive
        ? `Conectando señal: ${targetTrack.label}...`
        : `Cambiando idioma a ${targetTrack.label}...`
    );
    showLanguageNotice({
      type: 'connecting',
      title: videoState.isLive
        ? `⏳ Conectando señal: ${targetTrack.label}...`
        : `⏳ Cargando idioma: ${targetTrack.label}...`,
      subtitle: 'Conectando servidor HD...',
    });

    try {
      const params = new URLSearchParams({
        url: targetTrack.sourceUrl,
        resolverType: targetTrack.resolverType,
        preferLang: String(targetTrack.lang || 'ES').toUpperCase(),
        title: videoState.title,
        ...(isNestedSandboxFrame ? { sandboxed: '1' } : {}),
      });
      const res = await fetch(`/api/extract/stream?${params.toString()}`, { signal });
      const data = await res.json().catch(() => null);
      if (reqSeq !== extractionReqSeqRef.current) return false;

      if (!res.ok || !data?.success || !data?.streamUrl) {
        if (videoState.isLive) {
          if (!selectOpts?.isAutoFailover) {
            showLanguageNotice({
              type: 'warning',
              title: `⚠️ Señal no disponible: ${targetTrack.label}`,
              subtitle: 'Mantenemos tu emisión actual. Puedes elegir otra señal manualmente.',
            });
          }
          return false;
        }

        const requestedLang = String(targetTrack.lang || '').toUpperCase();
        const sameLangIdx = videoState.tracks.findIndex(
          (tr, idx) =>
            idx !== trackIndex && String(tr.lang || '').toUpperCase() === requestedLang
        );
        if (sameLangIdx !== -1) {
          isExtractingRef.current = false;
          setIsExtracting(false);
          setTimeout(() => {
            void handleSelectTrack(sameLangIdx, resumeAt);
          }, 10);
          return true;
        }

        const msg = `El servidor de "${targetTrack.label}" no responde ahora mismo.`;
        setExtractionError(msg);
        showLanguageNotice({
          type: 'warning',
          title: `Servidor ocupado o no disponible: ${targetTrack.label}`,
          subtitle: 'Puedes reintentar o elegir otro servidor en la lista.',
        });
        return false;
      }

      const nextMode = (data.mode || resolveTrackPlaybackMode(targetTrack, videoState.mode)) as PlaybackEngineMode;
      const streamValidation = normalizeAndValidateVideoSource(data.streamUrl, nextMode);
      if (!streamValidation.valid) {
        setExtractionError('La señal alternativa devolvió una URL no válida.');
        return false;
      }

      const updatedTracks = videoState.tracks.map((tr, idx) =>
        idx === trackIndex ? { ...tr, resolvedStreamUrl: streamValidation.normalizedUrl } : tr
      );

      const nextState: VideoState = {
        ...videoState,
        mode: nextMode,
        url: streamValidation.normalizedUrl,
        rawSourceUrl: targetTrack.sourceUrl,
        subtitle: targetTrack.label,
        currentTime: resumeAt,
        isPlaying: true,
        tracks: updatedTracks,
        activeTrackIndex: trackIndex,
        manualTrackSelectedAt: selectOpts?.isAutoFailover ? undefined : Date.now(),
        lastUpdated: Date.now(),
        updatedBy: profileName,
      };

      clearExtractionSnapshot();
      videoStateUrlRef.current = nextState.url;
      setVideoState(nextState);
      commitVideoStateSync('change_url', nextState);
      showLanguageNotice({
        type: 'connecting',
        title: `⏳ Conectando fuente: ${targetTrack.label}`,
        subtitle: videoState.isLive
          ? 'Abriendo señal en directo...'
          : 'Cargando audio en la sala...',
      });
      return true;
    } catch (err: unknown) {
      if (isAbortError(err) || reqSeq !== extractionReqSeqRef.current) return false;
      if (!videoState.isLive) {
        setExtractionError('Error al cambiar de fuente.');
      }
      showLanguageNotice({
        type: 'error',
        title: `⚠️ Error al conectar ${targetTrack.label}`,
        subtitle: 'No se pudo conectar con ese servidor.',
      });
      return false;
    } finally {
      if (reqSeq === extractionReqSeqRef.current) {
        isExtractingRef.current = false;
        setIsExtracting(false);
      }
    }
  };

  const handleAutoSwitchBackupTrack = async (
    reason = 'h264_recovery',
    atSec?: number
  ): Promise<boolean> => {
    if (!canChangeMedia || videoState.tracks.length <= 1) return false;

    const streamKey = getFailureStreamKey({
      isLive: videoState.isLive,
      title: videoState.title,
      season: videoState.seriesMeta?.season,
      episode: videoState.seriesMeta?.episode,
      tracks: videoState.tracks,
      rawSourceUrl: videoState.rawSourceUrl,
    });
    let failedMap = failedRuntimeUrlsByStream.get(streamKey);
    if (!failedMap) {
      failedMap = new Map<string, number>();
      failedRuntimeUrlsByStream.set(streamKey, failedMap);
    }

    const nowMs = Date.now();
    if (videoState.isLive) {
      for (const [urlKey, failedAt] of failedMap.entries()) {
        if (nowMs - failedAt > LIVE_TRACK_FAILURE_COOLDOWN_MS) {
          failedMap.delete(urlKey);
        }
      }
    }

    const currentTrack = videoState.tracks[videoState.activeTrackIndex];
    const currentRawUrl = normalizeFailureTrackUrl(
      currentTrack?.sourceUrl || videoState.rawSourceUrl
    );
    const currentResolvedUrl = normalizeFailureTrackUrl(currentTrack?.resolvedStreamUrl);
    if (currentRawUrl) {
      failedMap.set(currentRawUrl, nowMs);
      if (currentResolvedUrl) {
        failedMap.set(currentResolvedUrl, nowMs);
      }
      if (reason === 'signed_url_expired' && currentTrack?.resolvedStreamUrl) {
        setVideoState((prev) => ({
          ...prev,
          tracks: prev.tracks.map((tr, idx) =>
            idx === prev.activeTrackIndex ? { ...tr, resolvedStreamUrl: undefined } : tr
          ),
        }));
      }
      if (isGoogleTvEnvironment()) {
        recordTvTrackFailure(videoState.title, currentRawUrl, reason);
      }
      // Never mark all same-origin /api/... proxy routes as dead, and skip host-wide poisoning on transient startup timeouts
      const isLocalProxyRoute =
        currentRawUrl.startsWith('/') ||
        /\/api\/(?:providers\/live|iptv\/live|belix\/stream|hls-proxy|dvb-live)\b/i.test(currentRawUrl);
      const isTransientStartupTimeout = reason === 'manifest_startup_timeout';
      const deadHostKey =
        isLocalProxyRoute || isTransientStartupTimeout ? '' : extractTrackHostKey(currentRawUrl);
      if (deadHostKey) {
        for (const tr of videoState.tracks) {
          const normTrackUrl = normalizeFailureTrackUrl(tr.sourceUrl);
          if (normTrackUrl && extractTrackHostKey(normTrackUrl) === deadHostKey) {
            failedMap.set(normTrackUrl, nowMs);
          }
        }
      }
      fetch('/api/metrics/qoe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: isGoogleTvEnvironment() ? 'tv' : 'web',
          startupMs: 0,
          sourceUrl: currentRawUrl,
          failed: true,
          stallFailoverUsed: true,
        }),
      }).catch(() => {});
    }

    const resumeSec = videoState.isLive
      ? 0
      : Math.max(0, Math.floor(atSec ?? (videoState.currentTime || 0)));

    const failedProviderGroups = new Set<string>();
    const initialProviderGroup = extractLiveProviderGroup(currentRawUrl);
    if (initialProviderGroup) {
      failedProviderGroups.add(initialProviderGroup);
    }

    if (videoState.isLive) {
      // Collect up to 3 diverse live backup candidates and probe their manifests IN PARALLEL
      // so failover completes in <= 3 seconds instead of 30-55 seconds sequentially.
      const candidateIndices: number[] = [];
      const tempFailed = new Set<string>(failedMap.keys());
      const tempGroups = new Set<string>(failedProviderGroups);
      for (let i = 0; i < 3; i++) {
        const pickedIdx = pickBestCleanSatelliteTrackIndex(
          videoState.tracks,
          videoState.activeTrackIndex,
          tempFailed,
          tempGroups
        );
        if (pickedIdx === -1 || candidateIndices.includes(pickedIdx)) break;
        candidateIndices.push(pickedIdx);
        const pickedUrl = normalizeFailureTrackUrl(videoState.tracks[pickedIdx]?.sourceUrl);
        if (pickedUrl) {
          tempFailed.add(pickedUrl);
          const g = extractLiveProviderGroup(pickedUrl);
          if (g) tempGroups.add(g);
        }
      }
      if (candidateIndices.length === 0 && videoState.tracks.length > 1) {
        const oldestBackup = videoState.tracks
          .map((tr, idx) => ({
            tr,
            idx,
            failedAt: failedMap!.get(normalizeFailureTrackUrl(tr.sourceUrl)) || 0,
          }))
          .filter(
            ({ tr, idx }) =>
              idx !== videoState.activeTrackIndex &&
              Boolean(tr.sourceUrl) &&
              tr.resolverType !== 'cloud_browser'
          )
          .sort((a, b) => a.failedAt - b.failedAt)[0];
        if (
          oldestBackup &&
          (oldestBackup.failedAt === 0 ||
            nowMs - oldestBackup.failedAt >= LIVE_TRACK_FAILURE_COOLDOWN_MS)
        ) {
          failedMap.delete(normalizeFailureTrackUrl(oldestBackup.tr.sourceUrl));
          candidateIndices.push(oldestBackup.idx);
        }
      }

      const probeLiveCandidate = async (idx: number): Promise<number | null> => {
        const tr = videoState.tracks[idx];
        const raw = String(tr?.resolvedStreamUrl || tr?.sourceUrl || '').trim();
        if (!raw) return null;
        const safeUrl = toHttpsSafeLiveStreamUrl(raw);
        if (!/^\/api\/(?:providers\/live|iptv\/live|belix\/stream|hls-proxy|futbolvivo\/live)\b/i.test(safeUrl)) {
          return idx;
        }
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 3_000);
        try {
          const r = await fetch(safeUrl, { signal: ctrl.signal });
          if (!r.ok) return null;
          const body = await r.text();
          return body.includes('#EXTM3U') && !/<!doctype|<html\b/i.test(body) ? idx : null;
        } catch {
          return null;
        } finally {
          clearTimeout(t);
        }
      };

      if (candidateIndices.length > 0) {
        const winnerIdx = await new Promise<number | null>((resolve) => {
          let pending = candidateIndices.length;
          let settled = false;
          for (const idx of candidateIndices) {
            void probeLiveCandidate(idx).then((okIdx) => {
              if (!settled && okIdx !== null) {
                settled = true;
                resolve(okIdx);
                return;
              }
              if (okIdx === null) {
                const deadUrl = normalizeFailureTrackUrl(videoState.tracks[idx]?.sourceUrl);
                if (deadUrl) failedMap!.set(deadUrl, Date.now());
              }
              pending -= 1;
              if (pending <= 0 && !settled) {
                settled = true;
                resolve(null);
              }
            });
          }
        });

        if (winnerIdx !== null) {
          const backupTrack = videoState.tracks[winnerIdx];
          showLanguageNotice({
            type: 'warning',
            title: '⚡ Señal alternativa activada',
            subtitle: `Cambiando a ${backupTrack?.label || 'otra señal'}...`,
          });
          const switched = await handleSelectTrack(winnerIdx, 0, {
            isAutoFailover: true,
            skipPreProbe: true,
          });
          if (switched) return true;
        }
      }
    } else {
      const maxAttempts = Math.min(4, Math.max(1, videoState.tracks.length - 1));
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        const failedSet = new Set<string>(failedMap.keys());
        const nextIdx = pickNextVodBackupTrackIndex(
          videoState.tracks,
          videoState.activeTrackIndex,
          failedSet
        );
        if (nextIdx === -1) break;

        const backupTrack = videoState.tracks[nextIdx];
        showLanguageNotice({
          type: 'warning',
          title: '⚡ Servidor alternativo activado',
          subtitle: `Probando automáticamente ${backupTrack.label}.`,
        });

        const switched = await handleSelectTrack(nextIdx, resumeSec, { isAutoFailover: true });
        if (switched) {
          return true;
        }

        const failedCandidateUrl = normalizeFailureTrackUrl(backupTrack?.sourceUrl);
        if (failedCandidateUrl) {
          failedMap.set(failedCandidateUrl, Date.now());
        }
      }
    }

    if (!videoState.isLive) {
      setIsExtracting(false);
      isExtractingRef.current = false;
      setExtractionError(
        'Ninguno de los servidores disponibles respondió para este título. Prueba otra versión o título.'
      );
    }
    showLanguageNotice({
      type: 'error',
      title: '⚠️ Sin servidores adicionales operativos',
      subtitle: 'Se probaron las fuentes alternativas disponibles.',
    });
    return false;
  };

  const handlePlayCustomUrl = async (
    rawUrl: string,
    meta?: { title?: string; subtitle?: string; poster?: string }
  ) => {
    if (!canChangeMedia) {
      showHostLockNotice(participants.find((p) => p.id === hostId)?.name);
      return;
    }
    const { reqSeq, signal } = beginMediaExtraction();
    setActiveSportsMatch(null);
    setActiveMatchDetails(null);
    setActiveMovieContext(null);
    scrollDesktopToPlayer();
    setIsExtracting(true);
    isExtractingRef.current = true;
    setLoadingItemId('custom-url');
    setExtractionError(null);
    setExtractionLabel(
      meta?.title
        ? `Cargando ${meta.title}...`
        : 'Analizando enlace y extrayendo flujo limpio...'
    );

    try {
      if (rawUrl.startsWith('/api/cinestudio/')) {
        const headRes = await fetch(rawUrl, { method: 'HEAD', signal }).catch(() => null);
        if (reqSeq !== extractionReqSeqRef.current) return;
        if (!headRes || !headRes.ok) {
          clearExtractionSnapshot();
          setExtractionError(
            'El archivo MP4 temporal ya no está en el servidor. Pulsa «Re-Renderizar Master HD» en CineStudio Pro.'
          );
          return;
        }
        const nextState: VideoState = {
          mode: 'direct',
          url: rawUrl,
          rawSourceUrl: rawUrl,
          title: meta?.title || 'Resumen CineStudio Pro',
          subtitle: meta?.subtitle || 'MP4 HD Verificado',
          poster: meta?.poster || undefined,
          backdrop: meta?.poster || undefined,
          currentTime: 0,
          isPlaying: true,
          isLive: false,
          tracks: [],
          activeTrackIndex: 0,
          seriesMeta: undefined,
          lastUpdated: Date.now(),
          updatedBy: profileName,
        };
        clearExtractionSnapshot();
        videoStateUrlRef.current = nextState.url;
        setVideoState(nextState);
        commitVideoStateSync('change_url', nextState);
        playCinemaSound('play');
        return;
      }

      const params = new URLSearchParams({
        url: rawUrl,
        ...(meta?.title ? { title: meta.title } : {}),
        ...(isNestedSandboxFrame ? { sandboxed: '1' } : {}),
      });
      const { ok: resOk, data } = await safeFetchJson<{
        success?: boolean;
        streamUrl?: string;
        mode?: VideoState['mode'];
        title?: string;
        poster?: string;
        backdrop?: string;
        resolvedLabel?: string;
        tracks?: StreamTrack[];
        subtitles?: VideoState['subtitles'];
      }>(`/api/extract/stream?${params.toString()}`, { signal });
      if (reqSeq !== extractionReqSeqRef.current) return;

      if (resOk && data?.success && data?.streamUrl) {
        if (data.mode === 'cloud') {
          clearExtractionSnapshot();
          if (sessionMode === 'solo') {
            setExtractionError('Este enlace externo requiere modo sala. Pulsa «Ver con amigos».');
            return;
          }
          socketService.startCloudBrowser(data.streamUrl, profileName);
          return;
        }
        const nextState: VideoState = {
          mode: data.mode || 'hls',
          url: data.streamUrl,
          rawSourceUrl: rawUrl,
          title: meta?.title || data.title || 'Reproducción Directa HD',
          subtitle:
            meta?.subtitle ||
            (data.mode === 'youtube'
              ? 'YouTube Sincronizado'
              : data.mode === 'embed'
              ? 'Reproductor Web Integrado'
              : data.resolvedLabel || 'Flujo Nativo Sin Anuncios'),
          poster: meta?.poster || data.poster || undefined,
          backdrop: meta?.poster || data.backdrop || data.poster || undefined,
          currentTime: 0,
          isPlaying: true,
          isLive: false,
          tracks: data.tracks || [],
          activeTrackIndex: Math.max(
            0,
            Array.isArray(data.tracks)
              ? data.tracks.findIndex((tr: StreamTrack) => tr.resolvedStreamUrl === data.streamUrl)
              : 0
          ),
          subtitles: Array.isArray(data.subtitles) ? data.subtitles : undefined,
          seriesMeta: undefined,
          lastUpdated: Date.now(),
          updatedBy: profileName,
        };
        clearExtractionSnapshot();
        videoStateUrlRef.current = nextState.url;
        setVideoState(nextState);
        commitVideoStateSync('change_url', nextState);
        playCinemaSound('play');
      } else {
        clearExtractionSnapshot();
        if (sessionMode === 'solo') {
          setExtractionError('No se pudo extraer stream directo en modo solitario. Pulsa «Ver con amigos» para usar Cloud HD.');
          return;
        }
        socketService.startCloudBrowser(rawUrl, profileName);
      }
    } catch (err: unknown) {
      if (isAbortError(err) || reqSeq !== extractionReqSeqRef.current) return;
      clearExtractionSnapshot();
      if (sessionMode === 'solo') {
        setExtractionError('No se pudo cargar este enlace directo.');
        return;
      }
      socketService.startCloudBrowser(rawUrl, profileName);
    } finally {
      if (reqSeq === extractionReqSeqRef.current) {
        isExtractingRef.current = false;
        setIsExtracting(false);
        setLoadingItemId(null);
      }
    }
  };

  const handlePlayQueueItem = (qItem: RoomQueueItem) => {
    if (!canChangeMedia) {
      showHostLockNotice(participants.find((p) => p.id === hostId)?.name);
      return;
    }
    if (sessionMode !== 'solo') {
      socketService.removeFromQueue(qItem.id);
    }
    if (qItem.kind === 'youtube' && qItem.youtubeId) {
      deps.handlePlayYouTubeVideo({
        id: qItem.youtubeId,
        videoId: qItem.youtubeId,
        title: qItem.title,
        channel: qItem.addedBy,
        duration: 'HD',
        views: '',
        thumbnail: qItem.poster || '',
        url: qItem.url || `https://youtube.com/watch?v=${qItem.youtubeId}`,
      });
    } else if (qItem.kind === 'tv' && qItem.tmdbId) {
      const season = qItem.season || 1;
      const episode = qItem.episode || 1;
      void deps.handleReplayHistoryItem(
        {
          id: sanitizeItemKey(`tv-${qItem.tmdbId}-${season}-${episode}`),
          mediaType: 'tv',
          tmdbId: qItem.tmdbId,
          title: qItem.title,
          subtitle: qItem.subtitle || `${season}x${String(episode).padStart(2, '0')}`,
          poster: qItem.poster || '',
          backdrop: qItem.poster || '',
          season,
          episode,
          preferLang: qItem.preferLang || 'ES',
          watchedAt: Date.now(),
        },
        true
      );
    } else if (qItem.kind === 'movie') {
      void deps.handlePlayMovie(
        {
          id: qItem.id,
          tmdbId: qItem.tmdbId,
          title: qItem.title,
          year: 'HD',
          rating: '',
          overview: '',
          poster: qItem.poster || '',
          backdrop: qItem.poster || '',
          bingetrixUrl: qItem.url,
          gnulaUrl: qItem.gnulaUrl,
          vestUrl: qItem.vestUrl,
          languages: [],
        },
        qItem.preferLang || 'ES'
      );
    } else if (qItem.url) {
      void handlePlayCustomUrl(qItem.url);
    }
  };

  const handlePlaySecondaryChannel = async (optsArg: MultiScreenSourceInput) => {
    const cleanSourceUrl = String(optsArg.sourceUrl || '').trim();
    if (!cleanSourceUrl) return;

    if (!canChangeMedia) {
      showHostLockNotice(participants.find((p) => p.id === hostId)?.name);
      return;
    }

    const allUrls = Array.from(
      new Set([cleanSourceUrl, ...(optsArg.fallbackUrls || [])].map((u) => String(u || '').trim()).filter(Boolean))
    );

    const isPrimaryNative = videoState.mode === 'hls' || videoState.mode === 'direct';

    const isSameTitleAsPrimary =
      Boolean(optsArg.title && videoState.title) &&
      optsArg.title.trim().toLowerCase() === videoState.title.trim().toLowerCase();

    if (
      isPrimaryNative &&
      videoState.rawSourceUrl &&
      allUrls.includes(videoState.rawSourceUrl) &&
      (!optsArg.matchId || isSameTitleAsPrimary)
    ) {
      setActiveAudioSlot(0);
      scrollDesktopToPlayer();
      return;
    }

    if (isPrimaryNative) {
      const existingSecIdx = secondaryStreams.findIndex((s) => {
        if (optsArg.matchId && s.matchId) {
          return s.matchId === optsArg.matchId;
        }
        return Boolean(s.rawSourceUrl && allUrls.includes(s.rawSourceUrl));
      });
      if (existingSecIdx >= 0 && secondaryStreams[existingSecIdx]?.status !== 'error') {
        setActiveAudioSlot(existingSecIdx + 1);
        scrollDesktopToPlayer();
        return;
      }
    }

    if (!isPrimaryNative) {
      const tracks: StreamTrack[] = allUrls.map((u, idx) => ({
        id: `mv-ch-${idx}`,
        label: idx === 0 ? optsArg.title : `${optsArg.title} · Señal ${idx + 1}`,
        lang: 'ES',
        sourceUrl: u,
        resolverType: inferResolverType(u),
      }));
      await deps.handlePlaySportsMatch(
        {
          id: optsArg.matchId || `mv-init-${Date.now()}`,
          time: 'EN VIVO',
          sport: 'soccer',
          isLive: true,
          competition: optsArg.subtitle || 'Multi-Partido HD',
          title: optsArg.title,
          channels: tracks,
        },
        0
      );
      return;
    }

    if (secondaryExtractAbortRef.current) {
      try {
        secondaryExtractAbortRef.current.abort();
      } catch {
        // ignore
      }
    }
    const secCtrl = new AbortController();
    secondaryExtractAbortRef.current = secCtrl;

    setIsPlayerClosedLocally(false);
    setIsPlayerMinimized(false);
    scrollDesktopToPlayer();
    setLoadingItemId(`mv-${cleanSourceUrl}`);
    setExtractionError(null);

    try {
      const resolved = await extractLiveStreamWithFallbacks({
        sourceUrl: cleanSourceUrl,
        fallbackUrls: optsArg.fallbackUrls,
        title: optsArg.title,
        signal: secCtrl.signal,
      });

      if (secCtrl.signal.aborted) return;

      const desiredLayout: 'split' | 'corner' = optsArg.forceLayout || 'split';
      const nextItem: SecondaryStreamState = {
        id: `sec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        url: resolved.url,
        rawSourceUrl: resolved.rawSourceUrl,
        title: optsArg.title,
        subtitle: optsArg.subtitle,
        mode: resolved.mode,
        layout: desiredLayout,
        fallbackUrls: allUrls.filter((u) => u !== resolved.rawSourceUrl),
        matchId: optsArg.matchId,
        status: 'ready',
      };

      setSecondaryStreams((prev) => {
        const { list } = upsertSecondaryStreamList(prev, nextItem, {
          preferredSlotIndex: optsArg.preferredSlotIndex,
          activeAudioSlot,
        });
        return list;
      });
      playCinemaSound('play');
    } catch (err: unknown) {
      if (isAbortError(err) || secCtrl.signal.aborted) return;
      const errMsg = err instanceof Error && err.message ? err.message : '';
      setExtractionError(
        errMsg || 'Esta señal secundaria no está emitiendo en este momento.'
      );
    } finally {
      if (secondaryExtractAbortRef.current === secCtrl) {
        secondaryExtractAbortRef.current = null;
      }
      setLoadingItemId(null);
    }
  };

  const handleLaunchMultiMatchPreset = async (sources: MultiScreenSourceInput[]) => {
    const cleanSources = (sources || [])
      .filter((s) => Boolean(s?.sourceUrl?.trim()))
      .slice(0, MAX_SECONDARY_STREAMS + 1);
    if (cleanSources.length === 0) return;

    if (!canChangeMedia) {
      showHostLockNotice(participants.find((p) => p.id === hostId)?.name);
      return;
    }

    if (cleanSources.length === 1) {
      await handlePlaySecondaryChannel(cleanSources[0]);
      return;
    }

    if (multiPresetAbortRef.current) {
      try {
        multiPresetAbortRef.current.abort();
      } catch {
        // ignore
      }
    }
    const ctrl = new AbortController();
    multiPresetAbortRef.current = ctrl;

    triggerHaptic('medium');
    setIsPlayerClosedLocally(false);
    setIsPlayerMinimized(false);
    scrollDesktopToPlayer();
    setExtractionError(null);
    setLoadingItemId('multi-preset');
    setIsExtracting(true);
    isExtractingRef.current = true;
    setExtractionLabel(
      `Conectando Multi-Partido (${cleanSources.length} pantallas simultáneas)...`
    );

    try {
      const settled = await Promise.allSettled(
        cleanSources.map((src) =>
          extractLiveStreamWithFallbacks({
            sourceUrl: src.sourceUrl,
            fallbackUrls: src.fallbackUrls,
            title: src.title,
            signal: ctrl.signal,
          })
        )
      );

      if (ctrl.signal.aborted) return;

      const firstSuccessIdx = settled.findIndex((r) => r.status === 'fulfilled');
      if (firstSuccessIdx === -1) {
        setExtractionError(
          'Ninguna de las señales seleccionadas está respondiendo en este momento. Prueba otro partido o señal alternativa.'
        );
        return;
      }

      const primarySource = cleanSources[firstSuccessIdx];
      const primaryResolved = (
        settled[firstSuccessIdx] as PromiseFulfilledResult<{
          url: string;
          rawSourceUrl: string;
          mode: 'hls' | 'direct';
        }>
      ).value;

      const primaryTracks: StreamTrack[] = Array.from(
        new Set([primarySource.sourceUrl, ...(primarySource.fallbackUrls || [])].filter(Boolean))
      ).map((u, idx) => ({
        id: `mp-0-${idx}`,
        label: idx === 0 ? primarySource.title : `${primarySource.title} · Señal ${idx + 1}`,
        lang: 'ES',
        sourceUrl: u,
        resolverType: inferResolverType(u),
        resolvedStreamUrl: u === primaryResolved.rawSourceUrl ? primaryResolved.url : undefined,
      }));

      const nextMainState: VideoState = {
        mode: primaryResolved.mode,
        url: primaryResolved.url,
        rawSourceUrl: primaryResolved.rawSourceUrl,
        title: primarySource.title,
        subtitle: primarySource.subtitle || `Multi-Partido (${cleanSources.length} pantallas)`,
        currentTime: 0,
        isPlaying: true,
        isLive: true,
        tracks: primaryTracks,
        activeTrackIndex: Math.max(
          0,
          primaryTracks.findIndex((t) => t.sourceUrl === primaryResolved.rawSourceUrl)
        ),
        seriesMeta: undefined,
        lastUpdated: Date.now(),
        updatedBy: profileName,
      };

      const nextSecondary: SecondaryStreamState[] = [];
      cleanSources.forEach((src, idx) => {
        if (idx === firstSuccessIdx) return;
        const result = settled[idx];
        if (result.status === 'fulfilled') {
          nextSecondary.push({
            id: `sec-preset-${idx}-${Date.now()}`,
            url: result.value.url,
            rawSourceUrl: result.value.rawSourceUrl,
            title: src.title,
            subtitle: src.subtitle,
            mode: result.value.mode,
            layout: 'split',
            fallbackUrls: src.fallbackUrls,
            matchId: src.matchId,
            status: 'ready',
          });
        } else {
          nextSecondary.push({
            id: `sec-preset-${idx}-${Date.now()}`,
            url: '',
            rawSourceUrl: src.sourceUrl,
            title: src.title,
            subtitle: src.subtitle,
            mode: 'hls',
            layout: 'split',
            fallbackUrls: src.fallbackUrls,
            matchId: src.matchId,
            status: 'error',
          });
        }
      });

      clearExtractionSnapshot();
      setActiveSportsMatch(null);
      setActiveMatchDetails(null);
      setActiveMovieContext(null);
      videoStateUrlRef.current = nextMainState.url;
      setVideoState(nextMainState);
      setSecondaryStreams(nextSecondary.slice(0, MAX_SECONDARY_STREAMS));
      setActiveAudioSlot(0);
      commitVideoStateSync('change_url', nextMainState);
      playCinemaSound('play');
    } catch (err: unknown) {
      if (isAbortError(err) || ctrl.signal.aborted) return;
      setExtractionError('No se pudo iniciar la sesión Multi-Partido.');
    } finally {
      if (multiPresetAbortRef.current === ctrl) {
        multiPresetAbortRef.current = null;
      }
      isExtractingRef.current = false;
      setIsExtracting(false);
      setLoadingItemId(null);
      setExtractionLabel('');
    }
  };

  const handleRetrySecondarySlot = async (slotIdx: number) => {
    const target = secondaryStreams[slotIdx];
    if (!target) return;

    const dedupPool = Array.from(
      new Set([target.rawSourceUrl, ...(target.fallbackUrls || [])].map((u) => String(u || '').trim()).filter(Boolean))
    );
    const rotated =
      dedupPool.length > 1
        ? [...dedupPool.slice(1), dedupPool[0]]
        : dedupPool;
    const retryPrimary = rotated[0] || target.rawSourceUrl;
    const retryFallbacks = rotated.slice(1);

    setSecondaryStreams((prev) =>
      prev.map((item, i) => (i === slotIdx ? { ...item, status: 'loading' } : item))
    );

    try {
      const resolved = await extractLiveStreamWithFallbacks({
        sourceUrl: retryPrimary,
        fallbackUrls: retryFallbacks,
        title: target.title,
      });
      setSecondaryStreams((prev) =>
        prev.map((item, i) =>
          i === slotIdx
            ? {
                ...item,
                url: resolved.url,
                rawSourceUrl: resolved.rawSourceUrl,
                fallbackUrls: dedupPool.filter((u) => u !== resolved.rawSourceUrl),
                mode: resolved.mode,
                status: 'ready',
              }
            : item
        )
      );
    } catch {
      setSecondaryStreams((prev) =>
        prev.map((item, i) => (i === slotIdx ? { ...item, status: 'error' } : item))
      );
    }
  };

  const handleSetMultiAudioSlot = (slot: number) => {
    triggerHaptic('light');
    if (slot < 0 || slot > secondaryStreams.length) {
      setActiveAudioSlot(0);
      return;
    }
    setActiveAudioSlot(slot);
  };

  const handleSwapSecondaryStream = (slotIdx = 0) => {
    const targetSec = secondaryStreams[slotIdx];
    if (!targetSec) return;
    if (!canChangeMedia) {
      showHostLockNotice(participants.find((p) => p.id === hostId)?.name);
      return;
    }
    triggerHaptic('medium');

    const prevMain = videoState;
    const promotedTrackUrls = Array.from(
      new Set(
        [targetSec.rawSourceUrl, ...(targetSec.fallbackUrls || [])]
          .map((u) => String(u || '').trim())
          .filter(Boolean)
      )
    );
    const promotedTracks: StreamTrack[] = promotedTrackUrls.map((u, idx) => ({
      id: `p1-swap-${idx}`,
      label: idx === 0 ? targetSec.title : `${targetSec.title} · Señal ${idx + 1}`,
      lang: 'ES',
      sourceUrl: u,
      resolverType: inferResolverType(u),
      resolvedStreamUrl: u === targetSec.rawSourceUrl ? targetSec.url : undefined,
    }));

    const promotedMain: VideoState = {
      mode: targetSec.mode,
      url: targetSec.url,
      rawSourceUrl: targetSec.rawSourceUrl,
      title: targetSec.title,
      subtitle: targetSec.subtitle || 'Multi-Partido · Pantalla Principal',
      currentTime: 0,
      isPlaying: true,
      isLive: true,
      tracks: promotedTracks,
      activeTrackIndex: Math.max(
        0,
        promotedTracks.findIndex((t) => t.sourceUrl === targetSec.rawSourceUrl)
      ),
      seriesMeta: undefined,
      lastUpdated: Date.now(),
      updatedBy: profileName,
    };

    if (prevMain.mode === 'hls' || prevMain.mode === 'direct') {
      const demoted: SecondaryStreamState = {
        id: `sec-swap-${Date.now()}-${slotIdx}`,
        url: prevMain.url,
        rawSourceUrl: prevMain.rawSourceUrl,
        title: prevMain.title,
        subtitle: prevMain.subtitle,
        mode: prevMain.mode,
        layout: secondaryStreams.length >= 2 ? 'split' : targetSec.layout,
        fallbackUrls: (prevMain.tracks || []).map((t) => t.sourceUrl).filter(Boolean),
        status: 'ready',
      };
      setSecondaryStreams((prev) =>
        prev.map((item, i) => (i === slotIdx ? demoted : item))
      );
    } else {
      setSecondaryStreams((prev) => prev.filter((_, i) => i !== slotIdx));
    }

    setActiveAudioSlot(0);
    videoStateUrlRef.current = promotedMain.url;
    setVideoState(promotedMain);
    commitVideoStateSync('change_url', promotedMain);
  };

  const handleToggleSecondaryLayout = () => {
    triggerHaptic('light');
    setSecondaryStreams((prev) => {
      if (prev.length === 0) return prev;
      if (prev.length >= 2) {
        return prev.map((s) => ({ ...s, layout: 'split' }));
      }
      const nextLayout = prev[0].layout === 'split' ? 'corner' : 'split';
      return prev.map((s) => ({ ...s, layout: nextLayout }));
    });
  };

  const handleCloseSecondaryStream = (slotIdx?: number) => {
    triggerHaptic('light');
    const { list, nextAudioSlot } = removeSecondaryStreamAt(
      secondaryStreams,
      slotIdx,
      activeAudioSlot
    );
    setSecondaryStreams(list);
    setActiveAudioSlot(nextAudioSlot);
  };

  const handleCloseAllSecondaryStreams = () => {
    triggerHaptic('light');
    setSecondaryStreams([]);
    setActiveAudioSlot(0);
  };

  const handlePromoteCloudStreamToNative = (proxiedStreamUrl: string) => {
    if (!canChangeMedia) {
      showHostLockNotice(participants.find((p) => p.id === hostId)?.name);
      return;
    }
    triggerHaptic('success');
    if (sessionMode !== 'solo') {
      socketService.stopCloudBrowser();
    }
    const isMp4 = proxiedStreamUrl.includes('/api/ts-proxy');
    const nextState: VideoState = {
      mode: isMp4 ? 'direct' : 'hls',
      url: proxiedStreamUrl,
      rawSourceUrl: cloudState?.url || proxiedStreamUrl,
      title: cloudState?.title || 'Stream Capturado HD',
      subtitle: 'Reproducción nativa extraída del Cloud Browser',
      currentTime: 0,
      isPlaying: true,
      isLive: false,
      tracks: [],
      activeTrackIndex: 0,
      seriesMeta: undefined,
      lastUpdated: Date.now(),
      updatedBy: profileName,
    };
    setVideoState(nextState);
    commitVideoStateSync('change_url', nextState);
  };

  return {
    handleSelectTrack,
    handleAutoSwitchBackupTrack,
    handlePlayCustomUrl,
    handlePlayQueueItem,
    handlePlaySecondaryChannel,
    handleLaunchMultiMatchPreset,
    handleRetrySecondarySlot,
    handleSetMultiAudioSlot,
    handleSwapSecondaryStream,
    handleToggleSecondaryLayout,
    handleCloseSecondaryStream,
    handleCloseAllSecondaryStreams,
    handlePromoteCloudStreamToNative,
  };
}
