import { detectVodAudioLanguage } from '../../../shared/vodAudioLanguage';
import { socketService } from '../../services/socket';
import { playCinemaSound, triggerHaptic } from '../../utils/haptics';
import { sanitizeItemKey } from '../../utils/storage';
import { isAbortError } from '../../utils/appSessionHelpers';
import { fetchVodSearchJson, safeFetchJson } from '../../utils/safeFetchJson';
import { parsePositiveTmdbId } from '../../utils/seriesDockHelpers';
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
import { rankLiveBackups, chooseLiveBackup, noteLiveResult } from './liveBackup';
import { isGoogleTvEnvironment } from '../../utils/tvSpatialNav';
import { recordTvTrackFailure } from '../../utils/tvTrackPreferences';
import {
  getFailureStreamKey,
  normalizeFailureTrackUrl,
  pickNextVodBackupTrackIndex,
} from '../../utils/playbackFailureState';
import { markPlaybackTraceFailover } from '../../utils/playbackDiagnosticTracer';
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
const vodRescueAttemptsByStream = new Map<string, { count: number; lastAt: number }>();
const TRACK_FAILURE_COOLDOWN_MS = 30_000;
const VOD_RESCUE_COOLDOWN_MS = 90_000;
const MAX_VOD_RESCUE_ATTEMPTS = 2;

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
    selectOpts?: { isAutoFailover?: boolean }
  ): Promise<boolean> => {
    if (!canChangeMedia) {
      showHostLockNotice(participants.find((p) => p.id === hostId)?.name);
      return false;
    }
    const targetTrack = videoState.tracks[trackIndex];
    if (!targetTrack) return false;
    if (!videoState.isLive && selectOpts?.isAutoFailover && String(targetTrack.lang || '').toUpperCase() !== String(videoState.tracks[videoState.activeTrackIndex]?.lang || '').toUpperCase()) return false;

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

        beginMediaExtraction();
        clearExtractionSnapshot();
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
          seriesMeta: videoState.seriesMeta && !isAutoFailover
            ? { ...videoState.seriesMeta, preferredAudioLang: detectVodAudioLanguage(targetTrack.lang, targetTrack.label) || videoState.seriesMeta.preferredAudioLang }
            : videoState.seriesMeta,
          manualTrackSelectedAt: isAutoFailover ? undefined : Date.now(),
          lastUpdated: Date.now(),
          updatedBy: profileName,
        };
        videoStateUrlRef.current = instantState.url;
        setVideoState(instantState);
        commitVideoStateSync('change_url', instantState);
        return true;
      }
    }

    const { reqSeq, signal } = beginMediaExtraction();
    setIsExtracting(true);
    isExtractingRef.current = true;
    setExtractionError(null);
    setExtractionLabel(
      `${videoState.title} · Preparando reproducción...`
    );

    try {
      const params = new URLSearchParams({
        url: targetTrack.sourceUrl,
        resolverType: targetTrack.resolverType,
        preferLang: String(targetTrack.lang || 'ES').toUpperCase(),
        title: videoState.title,
        ...(isNestedSandboxFrame ? { sandboxed: '1' } : {}),
      });
      const res = await safeFetchJson<{
        success?: boolean; streamUrl?: string; mode?: VideoState['mode']; tracks?: StreamTrack[];
        backupStreamUrl?: string; subtitles?: VideoState['subtitles'];
      }>(`/api/extract/stream?${params.toString()}`, {
        signal, retries: 1, timeoutMs: selectOpts?.isAutoFailover ? 5000 : 16000,
      });
      const data = res.data;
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

        // The outer failover loop owns retries. Recursing by language can ping-pong forever.
        if (selectOpts?.isAutoFailover) return false;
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
        seriesMeta: videoState.seriesMeta && !selectOpts?.isAutoFailover
          ? { ...videoState.seriesMeta, preferredAudioLang: detectVodAudioLanguage(targetTrack.lang, targetTrack.label) || videoState.seriesMeta.preferredAudioLang }
          : videoState.seriesMeta,
        manualTrackSelectedAt: selectOpts?.isAutoFailover ? undefined : Date.now(),
        lastUpdated: Date.now(),
        updatedBy: profileName,
      };

      clearExtractionSnapshot();
      videoStateUrlRef.current = nextState.url;
      setVideoState(nextState);
      commitVideoStateSync('change_url', nextState);
      return true;
    } catch (err: unknown) {
      if (isAbortError(err) || reqSeq !== extractionReqSeqRef.current) return false;
      if (!videoState.isLive) {
        setExtractionError('Error al cambiar de fuente.');
      }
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
    if (!canChangeMedia) return false;
    if (videoState.isLive && videoState.tracks.length <= 1) return false;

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
      if (failedRuntimeUrlsByStream.size >= 128) {
        const oldest = failedRuntimeUrlsByStream.keys().next().value;
        if (oldest !== undefined) failedRuntimeUrlsByStream.delete(oldest);
      }
      failedRuntimeUrlsByStream.set(streamKey, failedMap);
    }

    const nowMs = Date.now();
    for (const [urlKey, failedAt] of failedMap) {
      if (nowMs - failedAt > TRACK_FAILURE_COOLDOWN_MS) failedMap.delete(urlKey);
    }

    const currentTrack = videoState.tracks[videoState.activeTrackIndex];
    const currentRawUrl = normalizeFailureTrackUrl(
      currentTrack?.sourceUrl || videoState.rawSourceUrl
    );
    const currentResolvedUrl = normalizeFailureTrackUrl(currentTrack?.resolvedStreamUrl || videoState.url);
    if (currentResolvedUrl) failedMap.set(currentResolvedUrl, nowMs);
    if (currentRawUrl) {
      if (videoState.isLive && currentTrack?.sourceUrl) {
        noteLiveResult(videoState.channelId || videoState.title, currentTrack.sourceUrl, false, nowMs);
      }
      failedMap.set(currentRawUrl, nowMs);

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
      fetch('/api/metrics/qoe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: isGoogleTvEnvironment() ? 'android-tv' : 'web',
          vertical: videoState.isLive ? 'tv' : 'cine',
          startupMs: 0,
          sourceUrl: currentRawUrl,
          failed: true,
          stallFailoverUsed: true,
        }),
      }).catch(() => {});
      // failedMap is scoped to this playback. One client cannot establish a global outage.
    }

    const resumeSec = videoState.isLive
      ? 0
      : Math.max(0, Math.floor(atSec ?? (videoState.currentTime || 0)));

    if (videoState.isLive) {
      const sequence = extractionReqSeqRef.current;
      const isCurrent = () => sequence === extractionReqSeqRef.current && videoStateUrlRef.current === videoState.url;
      const candidates = rankLiveBackups(videoState.tracks, videoState.activeTrackIndex, failedMap);
      const winner = await chooseLiveBackup(candidates, index => {
        const track = videoState.tracks[index];
        return toHttpsSafeLiveStreamUrl(track.resolvedStreamUrl || track.sourceUrl);
      }, isCurrent);
      if (!isCurrent()) return true; // new user selection owns the UI
      if (winner !== undefined) {
        const markLiveCandidateFailed = (idx: number) => {
          const tr = videoState.tracks[idx];
          if (!tr) return;
          const failNow = Date.now();
          const u1 = normalizeFailureTrackUrl(tr.sourceUrl);
          const u2 = normalizeFailureTrackUrl(tr.resolvedStreamUrl);
          if (u1) failedMap.set(u1, failNow);
          if (u2) failedMap.set(u2, failNow);
          if (tr.sourceUrl) {
            noteLiveResult(videoState.channelId || videoState.title, tr.sourceUrl, false, failNow);
          }
        };
        const nextTrack = videoState.tracks[winner];
        markPlaybackTraceFailover({
          reason,
          fromTrackIndex: videoState.activeTrackIndex,
          toTrackIndex: winner,
          nextTrackLabel: nextTrack?.label,
          nextSourceUrl: nextTrack?.resolvedStreamUrl || nextTrack?.sourceUrl,
        });
        const pendingSwitch = handleSelectTrack(winner, 0, { isAutoFailover: true });
        const attemptSeq = extractionReqSeqRef.current;
        if (await pendingSwitch || attemptSeq !== extractionReqSeqRef.current) return true;
        markLiveCandidateFailed(winner);
        // A non-HLS source may need extraction. Do not stop on its first failed lookup.
        for (const index of candidates.filter(index => index !== winner).slice(0, 3)) {
          const pending = handleSelectTrack(index, 0, { isAutoFailover: true });
          const nextSeq = extractionReqSeqRef.current;
          if (await pending || nextSeq !== extractionReqSeqRef.current) return true;
          markLiveCandidateFailed(index);
        }
      }
    } else {
      // End before the engine's 18s switch guard. A late rescue must not
      // replace the user's next choice after the player has given up.
      const rescueDeadline = Date.now() + 15_000;
      if (videoState.tracks.length > 1) {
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
          if (!backupTrack.resolvedStreamUrl && rescueDeadline - Date.now() < 10000) break;
          const pendingSwitch = handleSelectTrack(nextIdx, resumeSec, { isAutoFailover: true });
          const sequence = extractionReqSeqRef.current;
          const switched = await pendingSwitch;
          if (sequence !== extractionReqSeqRef.current) return true;
          if (switched) {
            return true;
          }

          const failedCandidateUrl = normalizeFailureTrackUrl(backupTrack?.sourceUrl);
          if (failedCandidateUrl) {
            failedMap.set(failedCandidateUrl, Date.now());
          }
          const failedCandidateResolved = normalizeFailureTrackUrl(backupTrack?.resolvedStreamUrl);
          if (failedCandidateResolved) {
            failedMap.set(failedCandidateResolved, Date.now());
          }
        }
      }

      // Bounded server-side rescue re-extraction (e.g. when a single VOD 4K MKV track fails with Error 4)
      const rescueEntry = vodRescueAttemptsByStream.get(streamKey);
      const recentRescue =
        rescueEntry && nowMs - rescueEntry.lastAt < VOD_RESCUE_COOLDOWN_MS ? rescueEntry : null;
      const attemptsSoFar = recentRescue?.count ?? 0;
      const canRescueVod =
        attemptsSoFar < MAX_VOD_RESCUE_ATTEMPTS &&
        Boolean(videoState.tmdbId || videoState.seriesMeta?.tmdbId || videoState.title);

      if (canRescueVod) {
        vodRescueAttemptsByStream.set(streamKey, { count: attemptsSoFar + 1, lastAt: nowMs });
        if (vodRescueAttemptsByStream.size > 64) {
          const oldestKey = vodRescueAttemptsByStream.keys().next().value;
          if (oldestKey !== undefined) vodRescueAttemptsByStream.delete(oldestKey);
        }

        const excludedList = Array.from(new Set([currentResolvedUrl, currentRawUrl, ...failedMap.keys()])).filter(Boolean).slice(0, 8);
        const currentLangRaw = String(currentTrack?.lang || 'ES').toUpperCase();
        const langCandidates: string[] = [currentLangRaw || 'ES'];
        const uniqueLangs = Array.from(new Set(langCandidates));
        const mediaType = videoState.seriesMeta ? 'tv' : 'movie';
        const tmdbId = videoState.seriesMeta?.tmdbId || videoState.tmdbId;
        const baseTitle =
          videoState.seriesMeta?.seriesTitle ||
          String(videoState.title || '').replace(/\s*·\s*\d+x\d+.*$/i, '').trim();

        const { reqSeq, signal } = beginMediaExtraction();
        setIsExtracting(true);
        isExtractingRef.current = true;
        setExtractionError(null);
        setExtractionLabel(`${videoState.title} · Buscando servidor alternativo compatible...`);

        try {
          for (const targetLang of uniqueLangs) {
            const params = new URLSearchParams({
              mediaType,
              preferLang: targetLang,
              force: '1',
              ...(tmdbId ? { tmdbId: String(tmdbId) } : {}),
              ...(baseTitle ? { title: baseTitle } : {}),
              ...(videoState.seriesMeta
                ? {
                    season: String(videoState.seriesMeta.season),
                    episode: String(videoState.seriesMeta.episode),
                  }
                : {}),
              ...(excludedList.length > 0 ? { excludeUrls: excludedList.join('|') } : {}),
              ...(isNestedSandboxFrame ? { sandboxed: '1' } : {}),
            });

            const { ok: rescueOk, data: rescueData } = await fetchVodSearchJson<{
              success?: boolean;
              streamUrl?: string;
              mode?: VideoState['mode'];
              tracks?: StreamTrack[];
              resolvedLabel?: string;
              resolvedLang?: string;
              languageFallbackUsed?: boolean;
              subtitles?: VideoState['subtitles'];
            }>(`/api/extract/stream?${params.toString()}`, {
              signal,
              timeoutMs: Math.max(250, rescueDeadline - Date.now()),
              retries: 1,
            });
            if (reqSeq !== extractionReqSeqRef.current) return true;
            if (!rescueOk || !rescueData?.success || !rescueData.streamUrl) continue;

            const normalizedNewUrl = normalizeFailureTrackUrl(rescueData.streamUrl);
            if (normalizedNewUrl && failedMap.has(normalizedNewUrl)) continue;

            const rescueTracks = Array.isArray(rescueData.tracks) ? rescueData.tracks : [];
            const rescueActiveIdx = Math.max(
              0,
              rescueTracks.findIndex(
                (tr) =>
                  tr.resolvedStreamUrl === rescueData.streamUrl ||
                  tr.sourceUrl === rescueData.streamUrl
              )
            );
            const activeRescueTrack = rescueTracks[rescueActiveIdx];
            if (rescueData.languageFallbackUsed || String(activeRescueTrack?.lang || rescueData.resolvedLang || '').toUpperCase() !== currentLangRaw) continue;
            const rescueMode = resolveTrackPlaybackMode(
              activeRescueTrack || {
                id: 'rescue-track',
                label: rescueData.resolvedLabel || targetLang,
                lang: targetLang,
                quality: 'HD',
                sourceUrl: rescueData.streamUrl,
                resolvedStreamUrl: rescueData.streamUrl,
                resolverType: /\.m3u8/i.test(rescueData.streamUrl) ? 'direct_hls' : 'direct_mp4',
              },
              rescueData.mode || 'hls'
            );
            const validation = normalizeAndValidateVideoSource(rescueData.streamUrl, rescueMode);
            if (!validation.valid) continue;

            const nextState: VideoState = {
              ...videoState,
              mode: rescueMode,
              url: validation.normalizedUrl,
              rawSourceUrl: activeRescueTrack?.sourceUrl || rescueData.streamUrl,
              subtitle: activeRescueTrack?.label || rescueData.resolvedLabel || videoState.subtitle,
              currentTime: resumeSec,
              isPlaying: true,
              tracks: rescueTracks.length > 0 ? rescueTracks : videoState.tracks,
              activeTrackIndex: rescueTracks.length > 0 ? rescueActiveIdx : 0,
              subtitles:
                Array.isArray(rescueData.subtitles) && rescueData.subtitles.length > 0
                  ? rescueData.subtitles
                  : videoState.subtitles,
              manualTrackSelectedAt: undefined,
              lastUpdated: Date.now(),
              updatedBy: profileName,
            };

            clearExtractionSnapshot();
            videoStateUrlRef.current = nextState.url;
            setVideoState(nextState);
            commitVideoStateSync('change_url', nextState);
            if (targetLang !== currentLangRaw) {
              showLanguageNotice({
                type: 'warning',
                title: `Cambio automático a ${targetLang}`,
                subtitle: `La fuente anterior falló; reproduciendo en ${nextState.subtitle || targetLang}`,
              });
            }
            return true;
          }
        } catch (err: unknown) {
          if (isAbortError(err) || reqSeq !== extractionReqSeqRef.current) return true;
        } finally {
          if (reqSeq === extractionReqSeqRef.current) {
            isExtractingRef.current = false;
            setIsExtracting(false);
          }
        }
      }
    }

    if (!videoState.isLive) {
      setIsExtracting(false);
      isExtractingRef.current = false;
      setExtractionError(
        'No se pudo iniciar el vídeo en el idioma elegido. Prueba otra fuente o idioma.'
      );
    }
    return false;
  };

  const handlePlayCustomUrl = async (
    rawUrl: string,
    meta?: {
      title?: string;
      subtitle?: string;
      poster?: string;
      mediaType?: 'movie' | 'tv';
      tmdbId?: string | number;
      season?: number;
      episode?: number;
      episodeTitle?: string;
      year?: string;
      preferLang?: string;
      sourceLabel?: string;
      sourceLang?: string;
      sourceCategory?: string;
      providerId?: string;
      providerSeriesId?: string;
      totalSeasons?: number;
      totalEpisodesInSeason?: number;
    }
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
    const isProviderVodOrSeries =
      /^\/api\/providers\/(?:vod|series-stream)\//i.test(rawUrl) &&
      Boolean(meta?.title) &&
      (meta?.mediaType === 'tv' || meta?.mediaType === 'movie');
    setExtractionLabel(
      isProviderVodOrSeries && meta?.title
        ? `Cargando ${meta.title} y buscando espejos (Movidy, Gnula, SeriesMetro...)`
        : meta?.title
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

      const cleanTmdbId =
        meta?.tmdbId !== undefined ? String(meta.tmdbId).replace(/\D/g, '') : '';
      const params = isProviderVodOrSeries
        ? new URLSearchParams({
            directUrl: rawUrl,
            mediaType: meta?.mediaType || 'tv',
            title: meta?.title || '',
            preferLang: meta?.preferLang || 'ES',
            ...(meta?.sourceLang ? { sourceLang: meta.sourceLang } : {}),
            ...(meta?.sourceCategory ? { sourceCategory: meta.sourceCategory } : {}),
            ...(cleanTmdbId ? { tmdbId: cleanTmdbId } : {}),
            ...(meta?.year && /^\d{4}$/.test(meta.year) ? { year: meta.year } : {}),
            ...(meta?.mediaType === 'tv' && meta.season
              ? { season: String(meta.season) }
              : {}),
            ...(meta?.mediaType === 'tv' && meta.episode
              ? { episode: String(meta.episode) }
              : {}),
            ...(meta?.episodeTitle ? { episodeTitle: meta.episodeTitle } : {}),
            ...(isNestedSandboxFrame ? { sandboxed: '1' } : {}),
          })
        : new URLSearchParams({
            url: rawUrl,
            ...(meta?.title ? { title: meta.title } : {}),
            ...(isNestedSandboxFrame ? { sandboxed: '1' } : {}),
          });
      const fetchStream = isProviderVodOrSeries ? fetchVodSearchJson : safeFetchJson;
      const { ok: resOk, data } = await fetchStream<{
        success?: boolean;
        streamUrl?: string;
        mode?: VideoState['mode'];
        title?: string;
        poster?: string;
        backdrop?: string;
        resolvedLabel?: string;
        tmdbId?: number;
        tracks?: StreamTrack[];
        subtitles?: VideoState['subtitles'];
      }>(`/api/extract/stream?${params.toString()}`, { signal });
      if (reqSeq !== extractionReqSeqRef.current) return;

      const buildProviderSeriesMeta = (resolvedTmdbId: number): VideoState['seriesMeta'] =>
        meta?.mediaType === 'tv' && meta.season && meta.episode
          ? {
              tmdbId: resolvedTmdbId,
              seriesTitle: meta.title || data?.title || 'Serie',
              season: meta.season,
              episode: meta.episode,
              episodeTitle: meta.episodeTitle || '',
              totalEpisodesInSeason:
                meta.totalEpisodesInSeason && meta.totalEpisodesInSeason > 0
                  ? meta.totalEpisodesInSeason
                  : 1,
              totalSeasons:
                meta.totalSeasons && meta.totalSeasons > 0 ? meta.totalSeasons : 1,
              poster: meta.poster || data?.poster || undefined,
              backdrop: meta.poster || data?.backdrop || undefined,
              ...(meta.providerId ? { providerId: meta.providerId } : {}),
              ...(meta.providerSeriesId ? { providerSeriesId: meta.providerSeriesId } : {}),
              ...(meta.sourceLabel ? { providerName: meta.sourceLabel } : {}),
              ...(meta.year ? { providerYear: meta.year } : {}),
            }
          : undefined;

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
        const resolvedTmdbId =
          parsePositiveTmdbId(cleanTmdbId) || parsePositiveTmdbId(data.tmdbId);
        const seriesMeta = buildProviderSeriesMeta(resolvedTmdbId);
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
          ...(resolvedTmdbId > 0 ? { tmdbId: resolvedTmdbId } : {}),
          seriesMeta,
          lastUpdated: Date.now(),
          updatedBy: profileName,
        };
        clearExtractionSnapshot();
        videoStateUrlRef.current = nextState.url;
        setVideoState(nextState);
        commitVideoStateSync('change_url', nextState);
        playCinemaSound('play');
      } else if (isProviderVodOrSeries) {
        // Never break direct Belix/Xtream episode playback if external mirror search times out.
        const fallbackTmdbId = parsePositiveTmdbId(cleanTmdbId);
        const fallbackMode: VideoState['mode'] = /\.m3u8(\?|$)/i.test(rawUrl) ? 'hls' : 'direct';
        const nextState: VideoState = {
          mode: fallbackMode,
          url: rawUrl,
          rawSourceUrl: rawUrl,
          title: meta?.title || 'Reproducción Directa HD',
          subtitle: meta?.subtitle || meta?.sourceLabel || 'Servidor Directo',
          poster: meta?.poster || undefined,
          backdrop: meta?.poster || undefined,
          currentTime: 0,
          isPlaying: true,
          isLive: false,
          tracks: [{
            id: 'provider-direct', label: meta?.sourceLabel || 'Servidor directo',
            sourceUrl: rawUrl, resolvedStreamUrl: rawUrl, lang: meta?.sourceLang || 'UNKNOWN',
            resolverType: fallbackMode === 'hls' ? 'direct_hls' : 'direct_mp4',
          }],
          activeTrackIndex: 0,
          ...(fallbackTmdbId > 0 ? { tmdbId: fallbackTmdbId } : {}),
          seriesMeta: buildProviderSeriesMeta(fallbackTmdbId),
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
      if (isProviderVodOrSeries) {
        const fallbackTmdbId = parsePositiveTmdbId(meta?.tmdbId);
        const fallbackMode: VideoState['mode'] = /\.m3u8(\?|$)/i.test(rawUrl) ? 'hls' : 'direct';
        const nextState: VideoState = {
          mode: fallbackMode,
          url: rawUrl,
          rawSourceUrl: rawUrl,
          title: meta?.title || 'Reproducción Directa HD',
          subtitle: meta?.subtitle || meta?.sourceLabel || 'Servidor Directo',
          poster: meta?.poster || undefined,
          backdrop: meta?.poster || undefined,
          currentTime: 0,
          isPlaying: true,
          isLive: false,
          tracks: [{
            id: 'provider-direct', label: meta?.sourceLabel || 'Servidor directo',
            sourceUrl: rawUrl, resolvedStreamUrl: rawUrl, lang: meta?.sourceLang || 'UNKNOWN',
            resolverType: fallbackMode === 'hls' ? 'direct_hls' : 'direct_mp4',
          }],
          activeTrackIndex: 0,
          ...(fallbackTmdbId > 0 ? { tmdbId: fallbackTmdbId } : {}),
          seriesMeta:
            meta?.mediaType === 'tv' && meta.season && meta.episode
              ? {
                  tmdbId: fallbackTmdbId,
                  seriesTitle: meta.title || 'Serie',
                  season: meta.season,
                  episode: meta.episode,
                  episodeTitle: meta.episodeTitle || '',
                  totalEpisodesInSeason:
                    meta.totalEpisodesInSeason && meta.totalEpisodesInSeason > 0
                      ? meta.totalEpisodesInSeason
                      : 1,
                  totalSeasons:
                    meta.totalSeasons && meta.totalSeasons > 0 ? meta.totalSeasons : 1,
                  poster: meta.poster || undefined,
                  ...(meta.providerId ? { providerId: meta.providerId } : {}),
                  ...(meta.providerSeriesId ? { providerSeriesId: meta.providerSeriesId } : {}),
                  ...(meta.sourceLabel ? { providerName: meta.sourceLabel } : {}),
                  ...(meta.year ? { providerYear: meta.year } : {}),
                }
              : undefined,
          lastUpdated: Date.now(),
          updatedBy: profileName,
        };
        videoStateUrlRef.current = nextState.url;
        setVideoState(nextState);
        commitVideoStateSync('change_url', nextState);
        playCinemaSound('play');
        return;
      }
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
