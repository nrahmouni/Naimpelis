import { preferRecentLive } from './liveBackup';
import { socketService } from '../../services/socket';
import { playCinemaSound } from '../../utils/haptics';
import { isAbortError } from '../../utils/appSessionHelpers';
import type {
  CatalogMovie,
  FavoriteChannelItem,
  SpanishTdtChannel,
  SportsMatch,
  StreamTrack,
  VideoState,
  WatchHistoryItem,
  YouTubeSearchItem,
} from '../../types';
import type { PlaybackCoreContext } from './playbackTypes';
import { createTrackAndQueuePlaybackHandlers } from './useTrackAndQueuePlayback';
import { extractTrackHostKey, mergeCustomTdtTracks } from '../../utils/customTdtSources';
import { isGoogleTvEnvironment, isTizenTvRuntime } from '../../utils/tvSpatialNav';
import { isWebOsTvRuntime } from '../../utils/webosRuntime';
import {
  isPriorityMovistarLaLigaVod4kTrack,
  isTargetMovistarLaLigaChannel,
  rankTdtTracksForTv,
} from '../../utils/tvTrackPreferences';
import { toHttpsSafeLiveStreamUrl } from '../../utils/videoPlaybackStateMachine';

interface LiveQueueExtras {
  handlePlayMovie: (
    movie: CatalogMovie,
    preferLang?: string,
    startOrOpts?: number | { startAtSec?: number; forceSpanish?: boolean }
  ) => Promise<void>;
  handleReplayHistoryItem: (item: WatchHistoryItem, forceRestart?: boolean) => Promise<void>;
  handlePlayYouTubeVideo: (item: YouTubeSearchItem) => void;
}

interface CachedLiveExtract {
  streamUrl: string;
  mode?: VideoState['mode'];
  expiresAt: number;
}

const liveExtractClientCache = new Map<string, CachedLiveExtract>();

function getClientExtractCacheKey(resolverType: string, sourceUrl: string): string {
  return `${resolverType || 'tdt_hls'}|${sourceUrl || ''}`;
}

function getCachedClientExtract(resolverType: string, sourceUrl: string): CachedLiveExtract | null {
  const key = getClientExtractCacheKey(resolverType, sourceUrl);
  const hit = liveExtractClientCache.get(key);
  if (hit && hit.expiresAt > Date.now() && hit.streamUrl) {
    return hit;
  }
  if (hit) liveExtractClientCache.delete(key);
  return null;
}

function setCachedClientExtract(
  resolverType: string,
  sourceUrl: string,
  streamUrl: string,
  mode?: VideoState['mode']
): void {
  if (!streamUrl) return;
  if (liveExtractClientCache.size > 160) {
    const firstKey = liveExtractClientCache.keys().next().value;
    if (firstKey) liveExtractClientCache.delete(firstKey);
  }
  liveExtractClientCache.set(getClientExtractCacheKey(resolverType, sourceUrl), {
    streamUrl,
    mode,
    expiresAt: Date.now() + 90_000,
  });
}

interface PreplayVerificationPayload {
  signalVerified: boolean;
  signalReason?: string;
  signalLatencyMs?: number;
  langVerified: boolean;
  requestedLang?: string;
  resolvedLang?: string;
  languageFallbackUsed?: boolean;
  epgVerified?: boolean;
  epgMatched?: boolean;
  epgChannelId?: string | null;
  epgChannelName?: string | null;
  epgCurrentProgram?: string | null;
  epgNextProgram?: string | null;
  epgMismatchReason?: string;
  epgSuggestedChannelId?: string | null;
  epgSuggestedChannelName?: string | null;
}

async function verifyChannelPreplay(opts: {
  channelId?: string;
  channelName: string;
  preferLang?: string;
  expectedProgram?: string;
  preferSelectedSignal?: boolean;
  fastMode?: boolean;
  tracks: Array<{ id?: string; label?: string; lang?: string; sourceUrl: string; resolverType?: string }>;
  signal: AbortSignal;
}): Promise<{
  ok: boolean;
  code?: string;
  selectedTrackIndex: number;
  resolvedStreamUrl?: string;
  backupStreamUrl?: string | null;
  discardedTrackUrls?: string[];
  verification?: PreplayVerificationPayload;
  error?: string;
}> {
  try {
    const isTvEnv = isGoogleTvEnvironment();
    const res = await fetch('/api/verify/preplay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channelId: opts.channelId,
        channelName: opts.channelName,
        preferLang: opts.preferLang || 'ES',
        expectedProgram: opts.expectedProgram || '',
        preferSelectedSignal: Boolean(opts.preferSelectedSignal),
        fastMode: Boolean(opts.fastMode),
        device: isTvEnv ? 'tv' : 'web',
        platform: isTizenTvRuntime() ? 'tizen' : isWebOsTvRuntime() ? 'webos' : undefined,
        tracks: opts.tracks,
      }),
      signal: opts.signal,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.success) {
      return {
        ok: false,
        code: typeof json?.code === 'string' ? json.code : undefined,
        selectedTrackIndex: 0,
        discardedTrackUrls: Array.isArray(json?.discardedTrackUrls) ? json.discardedTrackUrls : undefined,
        verification: json?.verification,
        error: json?.error,
      };
    }
    return {
      ok: true,
      selectedTrackIndex: typeof json.selectedTrackIndex === 'number' ? json.selectedTrackIndex : 0,
      resolvedStreamUrl: typeof json.resolvedStreamUrl === 'string' ? json.resolvedStreamUrl : undefined,
      backupStreamUrl: typeof json.backupStreamUrl === 'string' ? json.backupStreamUrl : null,
      discardedTrackUrls: Array.isArray(json.discardedTrackUrls) ? json.discardedTrackUrls : undefined,
      verification: json.verification,
    };
  } catch (err: unknown) {
    if (isAbortError(err) || opts.signal.aborted) {
      throw err;
    }
    return {
      ok: false,
      selectedTrackIndex: 0,
      error: 'No se pudo completar la verificación previa de la señal.',
    };
  }
}

function isInstantDirectTdtStream(sourceUrl: string, resolverType: string): boolean {
  if (!sourceUrl) return false;
  if (/^\/api\/(?:providers\/live|hls-proxy|iptv\/live|dvb-live|vod-manifest|futbolvivo\/live|belix\/stream)/i.test(sourceUrl)) {
    return true;
  }
  if (
    (resolverType === 'tdt_hls' || resolverType === 'direct_hls' || resolverType === 'direct_mp4') &&
    (/\.(?:m3u8|mp4|mkv|webm)(?:\?|$)/i.test(sourceUrl) ||
      /^https:\/\/([^/]*\.)?(rtvelivestream\.rtve\.es|3catdirectes\.cat|eitb\.eus|rmtv\.akamaized\.net)\//i.test(
        sourceUrl
      ))
  ) {
    return true;
  }
  return false;
}

function triggerBackgroundZappingWarmup(channelId?: string): void {
  const cleanId = String(channelId || '').trim();
  if (!cleanId || typeof fetch === 'undefined') return;
  void fetch('/api/stream/warmup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      reason: 'zapping_neighbor',
      currentChannelId: cleanId,
      maxTargets: 3,
      prioritizeFocused: true,
      awaitNetwork: false,
    }),
    keepalive: true,
  }).catch(() => {});
}

function pickDiverseBackupStreamUrl(
  primaryUrl: string,
  candidates: ReadonlyArray<{ url: string; resolverType?: string }>
): string | null {
  const primaryHost = extractTrackHostKey(primaryUrl);
  let sameHostFallback: string | null = null;
  for (const cand of candidates) {
    const u = String(cand.url || '').trim();
    if (!u || u === primaryUrl) continue;
    if (!isInstantDirectTdtStream(u, cand.resolverType || 'tdt_hls')) continue;
    const safeUrl = toHttpsSafeLiveStreamUrl(u);
    const host = extractTrackHostKey(u);
    if (host && host !== primaryHost) {
      return safeUrl;
    }
    if (!sameHostFallback) {
      sameHostFallback = safeUrl;
    }
  }
  return sameHostFallback;
}

export function useLiveAndQueuePlayback(
  ctx: PlaybackCoreContext,
  vodHandlers: LiveQueueExtras
) {
  const {
    opts,
    extractionReqSeqRef,
    activeHistoryIdRef,
    beginMediaExtraction,
    clearExtractionSnapshot,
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
    setVideoState,
    videoStateUrlRef,
    setIsExtracting,
    isExtractingRef,
    setActiveSportsMatch,
    setActiveMatchDetails,
    setShowLiveMatchDock,
    setActiveMovieContext,
    showHostLockNotice,
    scrollDesktopToPlayer,
  } = opts;

  const handlePlaySportsMatch = async (
    match: SportsMatch,
    channelIndex: number,
    failedIndices: Set<number> = new Set(),
    activeExtraction?: { reqSeq: number; signal: AbortSignal },
    allowSameMatchMirrorFallback = true,
    preferExplicitSignal = false
  ) => {
    if (!canChangeMedia) {
      showHostLockNotice(participants.find((p) => p.id === hostId)?.name);
      return;
    }
    const channel = match.channels[channelIndex];
    if (!channel) {
      setExtractionError('Este partido aún no tiene señal directa activa.');
      return;
    }

    const extraction = activeExtraction || beginMediaExtraction();
    const { reqSeq, signal } = extraction;

    if (failedIndices.size === 0) {
      setActiveMovieContext(null);
      setVideoState((prev) => (prev.seriesMeta ? { ...prev, seriesMeta: undefined } : prev));
      const parsedTeams = (() => {
        if (match.matchMeta) {
          return { ...match.matchMeta, competition: match.competition };
        }
        if (match.sport === 'soccer' && !match.is247Channel) {
          const clean = match.title.replace(/\s+·\s+.*$/, '').trim();
          const parts = clean.split(/\s+(?:vs\.?|v)\s+/i);
          if (parts.length === 2 && parts[0].trim().length >= 2 && parts[1].trim().length >= 2) {
            return {
              homeTeam: parts[0].trim(),
              awayTeam: parts[1].trim(),
              competition: match.competition,
            };
          }
        }
        return null;
      })();
      if (parsedTeams) {
        setActiveSportsMatch(parsedTeams);
        setActiveMatchDetails(null);
        setShowLiveMatchDock(true);
      } else {
        setActiveSportsMatch(null);
        setActiveMatchDetails(null);
      }
    }

    scrollDesktopToPlayer();
    setIsExtracting(true);
    isExtractingRef.current = true;
    setLoadingItemId(`${match.id}-${channelIndex}`);
    setExtractionError(null);
    setExtractionLabel(`${match.title} · Conectando ${channel.label}...`);
    activeHistoryIdRef.current = null;

    let activeChannelIndex = channelIndex;
    let activeChannel = channel;

    try {
      const sportsResolver = activeChannel.resolverType || 'sports_channel';
      let data: {
        success?: boolean;
        streamUrl?: string;
        backupStreamUrl?: string | null;
        mode?: VideoState['mode'] | 'cloud';
        canUseCloudBrowser?: boolean;
        error?: string;
      } | null = null;
      let resOk = false;
      let sportsPrecheck: Awaited<ReturnType<typeof verifyChannelPreplay>> = {
        ok: true,
        selectedTrackIndex: 0,
      };

      const candidatePool = match.channels
        .map((ch, idx) => ({ ch, idx }))
        .filter(({ idx }) => !failedIndices.has(idx));
      const orderedCandidates = [
        ...candidatePool.filter(({ idx }) => idx === channelIndex),
        ...candidatePool.filter(({ idx }) => idx !== channelIndex),
      ];
      const directCandidate = orderedCandidates[0]?.ch || activeChannel;
      const cachedSportsDirect = getCachedClientExtract(
        directCandidate.resolverType || sportsResolver,
        directCandidate.sourceUrl
      );
      const directUrlCandidate =
        cachedSportsDirect?.streamUrl || directCandidate.resolvedStreamUrl || directCandidate.sourceUrl;
      const isDirectIptvSignal =
        Boolean(cachedSportsDirect?.streamUrl) ||
        isInstantDirectTdtStream(
          directUrlCandidate,
          directCandidate.resolverType || sportsResolver
        ) ||
        /^\/api\/(?:providers\/live|iptv\/live|dvb-live|futbolvivo\/live|hls-proxy)/i.test(
          directUrlCandidate
        );

      if (isDirectIptvSignal && directUrlCandidate) {
        const safeDirectUrl = toHttpsSafeLiveStreamUrl(
          directUrlCandidate,
          (directCandidate as { referer?: string }).referer
        );
        const safeBackupUrl = pickDiverseBackupStreamUrl(
          directUrlCandidate,
          orderedCandidates.slice(1).map((item) => ({
            url: item.ch.resolvedStreamUrl || item.ch.sourceUrl,
            resolverType: item.ch.resolverType || 'tdt_hls',
          }))
        );
        data = {
          success: true,
          streamUrl: safeDirectUrl,
          backupStreamUrl: safeBackupUrl,
          mode:
            cachedSportsDirect?.mode ||
            (/\.(mp4|mkv|webm)(\?|$)/i.test(safeDirectUrl) ? 'direct' : 'hls'),
        };
        resOk = true;
      } else {
        setExtractionLabel(`${match.title} · Conectando señal...`);
        sportsPrecheck = await verifyChannelPreplay({
          channelName: activeChannel.label,
          preferLang: activeChannel.lang || 'ES',
          expectedProgram: match.is247Channel ? '' : match.title,
          preferSelectedSignal: channelIndex > 0 || preferExplicitSignal,
          fastMode: true,
          tracks: orderedCandidates.map(({ ch }) => ({
            id: ch.id,
            label: ch.label,
            lang: ch.lang || 'ES',
            sourceUrl: ch.resolvedStreamUrl || ch.sourceUrl,
            resolverType: ch.resolverType || 'sports_channel',
          })),
          signal,
        });
        if (reqSeq !== extractionReqSeqRef.current) return;

        if (sportsPrecheck.ok) {
          const picked = orderedCandidates[sportsPrecheck.selectedTrackIndex] || orderedCandidates[0];
          if (picked) {
            activeChannelIndex = picked.idx;
            activeChannel = picked.ch;
          }
          if (sportsPrecheck.resolvedStreamUrl) {
            resOk = true;
            data = {
              success: true,
              streamUrl: sportsPrecheck.resolvedStreamUrl,
              backupStreamUrl: sportsPrecheck.backupStreamUrl,
              mode: /\.(mp4|mkv|webm)(\?|$)/i.test(sportsPrecheck.resolvedStreamUrl) ? 'direct' : 'hls',
            };
          } else {
            const pickedResolver = activeChannel.resolverType || sportsResolver;
            const cachedSports = getCachedClientExtract(pickedResolver, activeChannel.sourceUrl);
            if (cachedSports) {
              data = {
                success: true,
                streamUrl: cachedSports.streamUrl,
                backupStreamUrl: sportsPrecheck.backupStreamUrl,
                mode: cachedSports.mode || 'hls',
              };
              resOk = true;
            } else {
              const params = new URLSearchParams({
                url: activeChannel.sourceUrl,
                resolverType: pickedResolver,
                title: match.title,
              });
              const res = await fetch(`/api/extract/stream?${params.toString()}`, { signal });
              resOk = res.ok;
              data = await res.json().catch(() => null);
              if (resOk && data?.success && data.streamUrl && data.mode !== 'cloud') {
                setCachedClientExtract(pickedResolver, activeChannel.sourceUrl, data.streamUrl, data.mode);
              }
            }
          }
        }
      }
      if (reqSeq !== extractionReqSeqRef.current) return;

      if (!sportsPrecheck.ok) {
        if (allowSameMatchMirrorFallback && match.channels.length > 1 && failedIndices.size === 0 && activeChannel.resolvedStreamUrl) {
          const nextFailed = new Set(failedIndices);
          nextFailed.add(activeChannelIndex);
          const remaining = match.channels
            .map((ch, idx) => ({ ch, idx }))
            .filter(({ idx }) => !nextFailed.has(idx));
          if (remaining[0]) {
            await handlePlaySportsMatch(match, remaining[0].idx, nextFailed, extraction, true);
            return;
          }
        }
        setExtractionError(
          sportsPrecheck.error ||
            `Ninguna señal activa con audio y vídeo limpio disponible para ${match.title}.`
        );
        return;
      }

      if (!resOk || !data?.success || !data?.streamUrl) {
        if (allowSameMatchMirrorFallback && match.channels.length > 1 && activeChannel.resolvedStreamUrl) {
          const nextFailed = new Set(failedIndices);
          nextFailed.add(activeChannelIndex);
          const remaining = match.channels
            .map((ch, idx) => ({ ch, idx }))
            .filter(({ idx }) => !nextFailed.has(idx));
          if (remaining[0]) {
            await handlePlaySportsMatch(match, remaining[0].idx, nextFailed, extraction, true);
            return;
          }
        }

        setExtractionError(
          data?.error ||
            `La señal "${activeChannel.label}" de ${match.title} no está disponible en este momento.`
        );
        return;
      }

      if (data.mode === 'cloud') {
        if (/footunder\.online|tilinhd|streamxhd/i.test(data.streamUrl || activeChannel.sourceUrl)) {
          setExtractionError('Señal temporalmente fuera de servicio.');
          return;
        }
        clearExtractionSnapshot();
        if (sessionMode === 'solo') {
          setExtractionError('Esta señal web requiere sala en vivo. Pulsa «Ver con amigos» o prueba otra señal.');
          return;
        }
        socketService.startCloudBrowser(data.streamUrl, profileName);
        return;
      }

      const vInfo = sportsPrecheck.verification;
      const epgLiveSuffix = vInfo?.epgCurrentProgram
        ? ` · En guía: ${vInfo.epgCurrentProgram}`
        : '';

      const discardedSet = new Set(sportsPrecheck.discardedTrackUrls || []);
      const healthyChannels = match.channels
        .map((c, idx) => (idx === activeChannelIndex ? { ...c, resolvedStreamUrl: data.streamUrl } : c))
        .filter((c, idx) => !failedIndices.has(idx) && (idx === activeChannelIndex || !discardedSet.has(c.sourceUrl)));
      const activeIdxInHealthy = Math.max(
        0,
        healthyChannels.findIndex((c) => c.id === activeChannel.id)
      );

      const nextState: VideoState = {
        mode: data.mode || 'hls',
        url: data.streamUrl,
        backupStreamUrl: data.backupStreamUrl || sportsPrecheck.backupStreamUrl || undefined,
        rawSourceUrl: activeChannel.sourceUrl,
        title: match.title,
        subtitle: `${match.competition} · ${activeChannel.label}${epgLiveSuffix}`,
        currentTime: 0,
        isPlaying: true,
        isLive: true,
        tracks: healthyChannels,
        activeTrackIndex: activeIdxInHealthy,
        seriesMeta: undefined,
        verification: vInfo
          ? {
              signalVerified: vInfo.signalVerified,
              langVerified: vInfo.langVerified,
              resolvedLang: vInfo.resolvedLang,
              epgVerified: vInfo.epgVerified,
              epgMatched: vInfo.epgMatched,
              epgCurrentProgram: vInfo.epgCurrentProgram,
              epgChannelName: vInfo.epgChannelName,
            }
          : undefined,
        lastUpdated: Date.now(),
        updatedBy: profileName,
      };

      clearExtractionSnapshot();
      videoStateUrlRef.current = nextState.url;
      setVideoState(nextState);
      commitVideoStateSync('change_url', nextState);
      playCinemaSound('play');
    } catch (err: unknown) {
      if (isAbortError(err) || reqSeq !== extractionReqSeqRef.current) return;
      setExtractionError('No se pudo conectar con la señal seleccionada.');
    } finally {
      if (reqSeq === extractionReqSeqRef.current) {
        isExtractingRef.current = false;
        setIsExtracting(false);
        setLoadingItemId(null);
      }
    }
  };

  const handlePlayTdtChannel = async (
    tdtCh: SpanishTdtChannel,
    signalIndex = 0,
    liveProgramHint?: string,
    activeExtraction?: { reqSeq: number; signal: AbortSignal },
    allowSameChannelBackup = true,
    failedSignals: Set<number> = new Set()
  ) => {
    if (!canChangeMedia) {
      showHostLockNotice(participants.find((p) => p.id === hostId)?.name);
      return;
    }
    const mergedTdtCh = failedSignals.size === 0 ? mergeCustomTdtTracks(tdtCh) : tdtCh;
    const effectiveTdtCh = (() => {
      if (
        signalIndex !== 0 ||
        failedSignals.size > 0 ||
        (!isTargetMovistarLaLigaChannel(mergedTdtCh.id, mergedTdtCh.dial) &&
          !isTargetMovistarLaLigaChannel(mergedTdtCh.name, mergedTdtCh.dial))
      ) {
        return mergedTdtCh;
      }
      const list = mergedTdtCh.channels || [];
      const prioIdx = list.findIndex((tr) =>
        isPriorityMovistarLaLigaVod4kTrack(mergedTdtCh.id || mergedTdtCh.name, tr, mergedTdtCh.dial)
      );
      if (prioIdx <= 0) return mergedTdtCh;
      const reordered = [...list];
      const [picked] = reordered.splice(prioIdx, 1);
      reordered.unshift(picked);
      return { ...mergedTdtCh, channels: reordered };
    })();
    const chosenSignal = effectiveTdtCh.channels[signalIndex] || effectiveTdtCh.channels[0];
    if (!chosenSignal) return;

    const extraction = activeExtraction || beginMediaExtraction();
    const { reqSeq, signal } = extraction;

    if (allowSameChannelBackup) {
      setActiveMovieContext(null);
      setVideoState((prev) => (prev.seriesMeta ? { ...prev, seriesMeta: undefined } : prev));
      const progParts = (liveProgramHint || '')
        .replace(/\s+·\s+.*$/, '')
        .split(/\s+(?:vs\.?|v)\s+/i);
      if (
        progParts.length === 2 &&
        progParts[0].trim().length >= 2 &&
        progParts[1].trim().length >= 2
      ) {
        setActiveSportsMatch({
          homeTeam: progParts[0].trim(),
          awayTeam: progParts[1].trim(),
          competition: tdtCh.name,
        });
        setActiveMatchDetails(null);
        setShowLiveMatchDock(true);
      } else {
        setActiveSportsMatch(null);
        setActiveMatchDetails(null);
      }
    }

    scrollDesktopToPlayer();
    setIsExtracting(true);
    isExtractingRef.current = true;
    setLoadingItemId(`tdt-${tdtCh.id}-${signalIndex}`);
    setExtractionError(null);
    setExtractionLabel(
      liveProgramHint
        ? `${effectiveTdtCh.name} · ${liveProgramHint}...`
        : `${effectiveTdtCh.name} · Conectando ${chosenSignal.label}...`
    );
    activeHistoryIdRef.current = null;

    const signalResolver = chosenSignal.resolverType || 'tdt_hls';
    const getNextFailedSet = (curFailed: Set<number>): Set<number> => {
      const nextFailed = new Set(curFailed);
      nextFailed.add(signalIndex);
      return nextFailed;
    };

    try {
      let resOk = false;
      let data: {
        success?: boolean;
        streamUrl?: string;
        backupStreamUrl?: string | null;
        mode?: VideoState['mode'];
        verification?: PreplayVerificationPayload;
        error?: string;
      } | null = null;
      let resolvedSignalIndex = signalIndex;
      let resolvedSignal = chosenSignal;
      let parallelPreflightRan = false;
      let discardedSet = new Set<string>();

      setExtractionLabel(
        `${effectiveTdtCh.name} · Conectando señal...`
      );

      const candidateSliceBase = effectiveTdtCh.channels
        .map((sig, idx) => ({ sig, idx }))
        .filter(({ idx }) => !failedSignals.has(idx));
      const isTvEnv = isGoogleTvEnvironment();
      const rankedCandidates =
        isTvEnv && failedSignals.size === 0 && signalIndex === 0
          ? rankTdtTracksForTv(effectiveTdtCh.name || effectiveTdtCh.id, effectiveTdtCh.channels).map(({ tr, origIdx }) => ({
              sig: tr,
              idx: origIdx,
            }))
          : candidateSliceBase;
      const autoTune = failedSignals.size === 0 && signalIndex === 0 && allowSameChannelBackup;
      const candidateSlice = autoTune
        ? preferRecentLive(effectiveTdtCh.id, rankedCandidates,
            isTargetMovistarLaLigaChannel(effectiveTdtCh.id, effectiveTdtCh.dial))
        : rankedCandidates;
      const primaryCandidate = candidateSlice[0];
      if ((autoTune || isTvEnv) && failedSignals.size === 0 && signalIndex === 0 && primaryCandidate) {
        resolvedSignalIndex = primaryCandidate.idx;
        resolvedSignal = primaryCandidate.sig;
      }
      const orderedCandidates =
        (autoTune || isTvEnv) && failedSignals.size === 0 && signalIndex === 0
          ? candidateSlice
          : [
              ...candidateSlice.filter(({ idx }) => idx === signalIndex),
              ...candidateSlice.filter(({ idx }) => idx !== signalIndex),
            ];

      const resolvedSigResolver = resolvedSignal.resolverType || 'tdt_hls';
      const canZapOptimistically =
        allowSameChannelBackup &&
        isInstantDirectTdtStream(resolvedSignal.sourceUrl, resolvedSigResolver);

      if (canZapOptimistically) {
        const cachedClient = getCachedClientExtract(resolvedSigResolver, resolvedSignal.sourceUrl);
        const rawOptimisticUrl = cachedClient?.streamUrl || resolvedSignal.sourceUrl;
        const optimisticUrl = toHttpsSafeLiveStreamUrl(
          rawOptimisticUrl,
          (resolvedSignal as { referer?: string }).referer
        );
        const optimisticTracks: StreamTrack[] = effectiveTdtCh.channels.map((sig, idx) => ({
          id: sig.id,
          label: `${effectiveTdtCh.name} · ${sig.label}`,
          lang: sig.lang || 'ES',
          quality: sig.quality,
          sourceUrl: sig.sourceUrl,
          resolverType: sig.resolverType || 'tdt_hls',
          resolvedStreamUrl: idx === resolvedSignalIndex ? optimisticUrl : undefined,
        }));
        const optimisticIdx = Math.max(
          0,
          optimisticTracks.findIndex((tr) => tr.sourceUrl === resolvedSignal.sourceUrl)
        );
        const optimisticBackupUrl = pickDiverseBackupStreamUrl(
          resolvedSignal.sourceUrl,
          orderedCandidates.slice(1).map(({ sig }) => ({
            url: sig.sourceUrl,
            resolverType: sig.resolverType || 'tdt_hls',
          }))
        );
        const optimisticState: VideoState = {
          mode:
            cachedClient?.mode ||
            (/\.(mp4|mkv|webm)(\?|$)/i.test(optimisticUrl) ? 'direct' : 'hls'),
          url: optimisticUrl,
          backupStreamUrl: optimisticBackupUrl || undefined,
          rawSourceUrl: resolvedSignal.sourceUrl,
          channelId: effectiveTdtCh.id,
          logoUrl: effectiveTdtCh.logoUrl,
          title: effectiveTdtCh.name,
          subtitle: liveProgramHint
            ? `En emisión: ${liveProgramHint} · ${effectiveTdtCh.network}`
            : `TV en Directo · ${effectiveTdtCh.network} · ${resolvedSignal.label}`,
          currentTime: 0,
          isPlaying: true,
          isLive: true,
          tracks: optimisticTracks,
          activeTrackIndex: optimisticIdx,
          seriesMeta: undefined,
          lastUpdated: Date.now(),
          updatedBy: profileName,
        };

        clearExtractionSnapshot();
        isExtractingRef.current = false;
        setIsExtracting(false);
        setLoadingItemId(null);
        videoStateUrlRef.current = optimisticState.url;
        setVideoState(optimisticState);
        commitVideoStateSync('change_url', optimisticState);
        playCinemaSound('play');
        triggerBackgroundZappingWarmup(effectiveTdtCh.id);

        // Avoid opening competing Xtream/Belix sockets in the background while the player is
        // actively tuning a single-slot provider stream (prevents 403 token revocation & timeouts).
        const isSingleSlotProviderZap = /^\/api\/(?:providers\/live|belix\/stream)\//i.test(
          resolvedSignal.sourceUrl
        );
        const bgPreflightTracks = isSingleSlotProviderZap
          ? orderedCandidates.filter(
              ({ sig }) => !/^\/api\/(?:providers\/live|belix\/stream)\//i.test(sig.sourceUrl)
            )
          : orderedCandidates;

        if (bgPreflightTracks.length > 0) {
          // Non-blocking background verification: hydrate EPG + backup mirror without interrupting a playing stream
          void verifyChannelPreplay({
            channelId: effectiveTdtCh.id,
            channelName: effectiveTdtCh.name,
            preferLang: resolvedSignal.lang || 'ES',
            expectedProgram: liveProgramHint || '',
            fastMode: isSingleSlotProviderZap,
            tracks: bgPreflightTracks.map(({ sig }) => ({
              id: sig.id,
              label: sig.label,
              lang: sig.lang || 'ES',
              sourceUrl: sig.sourceUrl,
              resolverType: sig.resolverType || 'tdt_hls',
            })),
            signal,
          })
          .then((preflight) => {
            if (signal.aborted || reqSeq !== extractionReqSeqRef.current) {
              return;
            }
            if (!preflight.ok) {
              return;
            }
            const vInfo = preflight.verification;
            const discardedBg = new Set(preflight.discardedTrackUrls || []);
            const pickedCandidate = bgPreflightTracks[preflight.selectedTrackIndex];
            const verifiedUrl = preflight.resolvedStreamUrl || pickedCandidate?.sig.sourceUrl;
            // Only swap URL if the optimistic signal was explicitly discarded (dead/slate/promo),
            // never interrupt a healthy optimistic stream that is already decoding frames.
            const activeVideoEl =
              typeof document !== 'undefined' ? document.querySelector('video') : null;
            const optimisticAlreadyDecoded =
              Boolean(activeVideoEl && activeVideoEl.readyState >= 2 && activeVideoEl.videoWidth > 0);
            const shouldSwitchToVerified =
              Boolean(verifiedUrl) &&
              verifiedUrl !== optimisticUrl &&
              discardedBg.has(resolvedSignal.sourceUrl) &&
              !optimisticAlreadyDecoded;

            if (shouldSwitchToVerified && verifiedUrl) {
              videoStateUrlRef.current = verifiedUrl;
            }

            setVideoState((prev) => {
              if (prev.title !== effectiveTdtCh.name || !prev.isLive) return prev;
              const verifiedProg = vInfo?.epgCurrentProgram || liveProgramHint;
              const langTag = vInfo?.resolvedLang ? ` · ${vInfo.resolvedLang}` : '';
              // Keep stable indices when background verification drops an earlier track.
              // A verified proxy URL may differ from the original channel URL.
              const switching = shouldSwitchToVerified && prev.url === optimisticUrl;
              const selected = switching ? pickedCandidate?.sig.sourceUrl : prev.tracks[prev.activeTrackIndex]?.sourceUrl;
              const nextTracks = prev.tracks.filter(tr => tr.sourceUrl === selected || !discardedBg.has(tr.sourceUrl));
              const nextIdx = nextTracks.findIndex(tr => tr.sourceUrl === selected);
              if (nextIdx < 0) return prev;
              if (switching) nextTracks[nextIdx] = { ...nextTracks[nextIdx], resolvedStreamUrl: verifiedUrl };
              return {
                ...prev,
                ...(shouldSwitchToVerified && verifiedUrl && prev.url === optimisticUrl
                  ? {
                      url: verifiedUrl,
                      rawSourceUrl: pickedCandidate?.sig.sourceUrl || prev.rawSourceUrl,
                      lastUpdated: Date.now(),
                    }
                  : {}),
                backupStreamUrl: preflight.backupStreamUrl || prev.backupStreamUrl,
                subtitle: verifiedProg
                  ? `En emisión: ${verifiedProg} · ${effectiveTdtCh.network}${langTag}`
                  : prev.subtitle,
                tracks: nextTracks,
                activeTrackIndex: nextIdx,
                verification: vInfo
                  ? {
                      signalVerified: vInfo.signalVerified,
                      langVerified: vInfo.langVerified,
                      resolvedLang: vInfo.resolvedLang,
                      epgVerified: vInfo.epgVerified,
                      epgMatched: vInfo.epgMatched,
                      epgCurrentProgram: vInfo.epgCurrentProgram,
                      epgChannelName: vInfo.epgChannelName,
                    }
                  : prev.verification,
              };
            });
          })
          .catch(() => {});
        }
        return;
      }

      if (
        isInstantDirectTdtStream(chosenSignal.sourceUrl, signalResolver) ||
        orderedCandidates.length > 1
      ) {
        parallelPreflightRan = true;
        let preflight = await verifyChannelPreplay({
          channelId: effectiveTdtCh.id,
          channelName: effectiveTdtCh.name,
          preferLang: chosenSignal.lang || 'ES',
          expectedProgram: liveProgramHint || '',
          tracks: orderedCandidates.map(({ sig }) => ({
            id: sig.id,
            label: sig.label,
            lang: sig.lang || 'ES',
            sourceUrl: sig.sourceUrl,
            resolverType: sig.resolverType || 'tdt_hls',
          })),
          signal,
        });
        if (reqSeq !== extractionReqSeqRef.current) return;

        let activeCandidatePool = orderedCandidates;
        if (!preflight.ok) {
          const firstDiscarded = new Set(preflight.discardedTrackUrls || []);
          const remainingCandidates = orderedCandidates.filter(
            ({ sig }) => !firstDiscarded.has(sig.sourceUrl)
          );
          const retryPool =
            remainingCandidates.length > 0 && remainingCandidates.length < orderedCandidates.length
              ? remainingCandidates.slice(0, 4)
              : [];

          if (retryPool.length > 0) {
            const retryPreflight = await verifyChannelPreplay({
              channelId: effectiveTdtCh.id,
              channelName: effectiveTdtCh.name,
              preferLang: chosenSignal.lang || 'ES',
              expectedProgram: liveProgramHint || '',
              tracks: retryPool.map(({ sig }) => ({
                id: sig.id,
                label: sig.label,
                lang: sig.lang || 'ES',
                sourceUrl: sig.sourceUrl,
                resolverType: sig.resolverType || 'tdt_hls',
              })),
              signal,
            });
            if (reqSeq !== extractionReqSeqRef.current) return;
            if (retryPreflight.ok) {
              preflight = retryPreflight;
              activeCandidatePool = retryPool;
            }
          }
        }

        discardedSet = new Set(preflight.discardedTrackUrls || []);
        if (preflight.ok) {
          const picked = activeCandidatePool[preflight.selectedTrackIndex] || activeCandidatePool[0];
          if (picked) {
            resolvedSignalIndex = picked.idx;
            resolvedSignal = picked.sig;
          }
          const directOrResolved =
            preflight.resolvedStreamUrl ||
            (isInstantDirectTdtStream(
              resolvedSignal.sourceUrl,
              resolvedSignal.resolverType || 'tdt_hls'
            )
              ? resolvedSignal.sourceUrl
              : '');
          if (directOrResolved) {
            resOk = true;
            data = {
              success: true,
              streamUrl: directOrResolved,
              backupStreamUrl: preflight.backupStreamUrl,
              mode: /\.(mp4|mkv|webm)(\?|$)/i.test(directOrResolved) ? 'direct' : 'hls',
              verification: preflight.verification,
            };
          }
        } else {
          setExtractionError(
            preflight.error ||
              `Ninguna señal activa con vídeo y audio disponible para ${effectiveTdtCh.name}.`
          );
          return;
        }
      } else {
        const cachedTdt = getCachedClientExtract(signalResolver, chosenSignal.sourceUrl);
        if (cachedTdt) {
          const preflight = await verifyChannelPreplay({
            channelId: effectiveTdtCh.id,
            channelName: effectiveTdtCh.name,
            preferLang: chosenSignal.lang || 'ES',
            expectedProgram: liveProgramHint || '',
            tracks: [
              {
                id: chosenSignal.id,
                label: chosenSignal.label,
                lang: chosenSignal.lang || 'ES',
                sourceUrl: cachedTdt.streamUrl,
                resolverType: 'tdt_hls',
              },
            ],
            signal,
          });
          if (reqSeq !== extractionReqSeqRef.current) return;
          if (preflight.ok) {
            resOk = true;
            data = {
              success: true,
              streamUrl: preflight.resolvedStreamUrl || cachedTdt.streamUrl,
              backupStreamUrl: preflight.backupStreamUrl,
              mode: cachedTdt.mode || 'hls',
              verification: preflight.verification,
            };
          }
        }
      }

      if (!data) {
        const params = new URLSearchParams({
          url: resolvedSignal.sourceUrl,
          resolverType: resolvedSignal.resolverType || signalResolver,
          title: effectiveTdtCh.name,
          channelId: effectiveTdtCh.id,
          preferLang: resolvedSignal.lang || 'ES',
          ...(liveProgramHint ? { expectedProgram: liveProgramHint } : {}),
        });
        const ctrl = new AbortController();
        const onParentAbort = () => ctrl.abort();
        if (signal.aborted) {
          ctrl.abort();
        } else {
          signal.addEventListener('abort', onParentAbort, { once: true });
        }
        const timeoutId = setTimeout(() => ctrl.abort(), 12_000);
        try {
          const res = await fetch(`/api/extract/stream?${params.toString()}`, { signal: ctrl.signal });
          resOk = res.ok;
          data = await res.json().catch(() => null);
          if (resOk && data?.success && data.streamUrl) {
            setCachedClientExtract(signalResolver, resolvedSignal.sourceUrl, data.streamUrl, data.mode);
          }
        } finally {
          clearTimeout(timeoutId);
          signal.removeEventListener('abort', onParentAbort);
        }
      }

      if (reqSeq !== extractionReqSeqRef.current) return;

      if (!resOk || !data?.success || !data?.streamUrl) {
        if (!parallelPreflightRan && allowSameChannelBackup && effectiveTdtCh.channels.length > 1) {
          const nextFailed = getNextFailedSet(failedSignals);
          const nextIdx = effectiveTdtCh.channels.findIndex((_, idx) => !nextFailed.has(idx));
          if (nextIdx !== -1) {
            await handlePlayTdtChannel(
              effectiveTdtCh,
              nextIdx,
              liveProgramHint,
              extraction,
              true,
              nextFailed
            );
            return;
          }
        }
        setExtractionError(
          `Ninguna señal verificada disponible en este instante para ${effectiveTdtCh.name}. Prueba recargar o activar VPN España.`
        );
        return;
      }

      const vInfo = data.verification;
      const verifiedProgramLabel = vInfo?.epgCurrentProgram || liveProgramHint;
      const verifiedLangTag = vInfo?.resolvedLang ? ` · ${vInfo.resolvedLang}` : '';

      const mappedTracks: StreamTrack[] = effectiveTdtCh.channels
        .map((sig, idx) => ({
          id: sig.id,
          label: `${effectiveTdtCh.name} · ${sig.label}`,
          lang: sig.lang || 'ES',
          quality: sig.quality,
          sourceUrl: sig.sourceUrl,
          resolverType: sig.resolverType || 'tdt_hls',
          resolvedStreamUrl: idx === resolvedSignalIndex ? data.streamUrl : undefined,
        }))
        .filter((tr, idx) => idx === resolvedSignalIndex || !discardedSet.has(tr.sourceUrl));

      const finalActiveIdx = Math.max(
        0,
        mappedTracks.findIndex((tr) => tr.sourceUrl === resolvedSignal.sourceUrl)
      );

      const nextState: VideoState = {
        mode: data.mode || 'hls',
        url: data.streamUrl,
        backupStreamUrl: data.backupStreamUrl || undefined,
        rawSourceUrl: resolvedSignal.sourceUrl,
        channelId: effectiveTdtCh.id,
        logoUrl: effectiveTdtCh.logoUrl,
        title: effectiveTdtCh.name,
        subtitle: verifiedProgramLabel
          ? `En emisión: ${verifiedProgramLabel} · ${effectiveTdtCh.network}${verifiedLangTag}`
          : `TV en Directo · ${effectiveTdtCh.network} · ${resolvedSignal.label}${verifiedLangTag}`,
        currentTime: 0,
        isPlaying: true,
        isLive: true,
        tracks: mappedTracks,
        activeTrackIndex: finalActiveIdx,
        seriesMeta: undefined,
        verification: vInfo
          ? {
              signalVerified: vInfo.signalVerified,
              langVerified: vInfo.langVerified,
              resolvedLang: vInfo.resolvedLang,
              epgVerified: vInfo.epgVerified,
              epgMatched: vInfo.epgMatched,
              epgCurrentProgram: vInfo.epgCurrentProgram,
              epgChannelName: vInfo.epgChannelName,
            }
          : undefined,
        lastUpdated: Date.now(),
        updatedBy: profileName,
      };

      clearExtractionSnapshot();
      videoStateUrlRef.current = nextState.url;
      setVideoState(nextState);
      commitVideoStateSync('change_url', nextState);
      playCinemaSound('play');
    } catch {
      if (signal.aborted || reqSeq !== extractionReqSeqRef.current) return;
      if (allowSameChannelBackup && effectiveTdtCh.channels.length > 1) {
        const nextFailed = getNextFailedSet(failedSignals);
        const nextIdx = effectiveTdtCh.channels.findIndex((_, idx) => !nextFailed.has(idx));
        if (nextIdx !== -1) {
          await handlePlayTdtChannel(
            effectiveTdtCh,
            nextIdx,
            liveProgramHint,
            extraction,
            true,
            nextFailed
          );
          return;
        }
      }
      setExtractionError(
        `No se pudo conectar con ${effectiveTdtCh.name}. Prueba otra señal o activa VPN España.`
      );
    } finally {
      if (reqSeq === extractionReqSeqRef.current) {
        isExtractingRef.current = false;
        setIsExtracting(false);
        setLoadingItemId(null);
      }
    }
  };

  const handlePlayFavoriteChannel = async (favCh: FavoriteChannelItem) => {
    if (!canChangeMedia) {
      showHostLockNotice(participants.find((p) => p.id === hostId)?.name);
      return;
    }
    const { reqSeq, signal } = beginMediaExtraction();

    const favParts = (favCh.title || '')
      .replace(/\s+·\s+.*$/, '')
      .split(/\s+(?:vs\.?|v)\s+/i);
    setActiveMovieContext(null);
    setVideoState((prev) => (prev.seriesMeta ? { ...prev, seriesMeta: undefined } : prev));
    if (
      favCh.sport === 'soccer' &&
      favParts.length === 2 &&
      favParts[0].trim().length >= 2 &&
      favParts[1].trim().length >= 2
    ) {
      setActiveSportsMatch({
        homeTeam: favParts[0].trim(),
        awayTeam: favParts[1].trim(),
        competition: favCh.competition,
      });
      setActiveMatchDetails(null);
      setShowLiveMatchDock(true);
    } else {
      setActiveSportsMatch(null);
      setActiveMatchDetails(null);
    }

    scrollDesktopToPlayer();
    setIsExtracting(true);
    isExtractingRef.current = true;
    setLoadingItemId(`favch-${favCh.favId}`);
    setExtractionError(null);
    setExtractionLabel(`${favCh.channelLabel} · Conectando canal favorito...`);
    activeHistoryIdRef.current = null;

    const isDirectTdtHls = /\.m3u8(\?|$)/i.test(favCh.channelUrl);
    const favResolver: StreamTrack['resolverType'] = isDirectTdtHls ? 'tdt_hls' : 'sports_channel';

    try {
      const params = new URLSearchParams({
        url: favCh.channelUrl,
        resolverType: favResolver,
        title: favCh.title || favCh.channelLabel,
      });
      const res = await fetch(`/api/extract/stream?${params.toString()}`, { signal });
      const data = await res.json().catch(() => null);
      if (reqSeq !== extractionReqSeqRef.current) return;

      if (!res.ok || !data?.success || !data?.streamUrl) {
        if (/footunder\.online|tilinhd|streamxhd|rojadirectv/i.test(favCh.channelUrl)) {
          setExtractionError(
            data?.error || `El canal "${favCh.channelLabel}" no responde en este instante.`
          );
          return;
        }
        clearExtractionSnapshot();
        if (sessionMode === 'solo') {
          setExtractionError('Este canal web requiere sala en directo. Pulsa «Ver con amigos».');
          return;
        }
        socketService.startCloudBrowser(favCh.channelUrl, profileName);
        return;
      }

      if (data.mode === 'cloud') {
        clearExtractionSnapshot();
        if (sessionMode === 'solo') {
          setExtractionError('Este canal web requiere sala en directo. Pulsa «Ver con amigos».');
          return;
        }
        socketService.startCloudBrowser(data.streamUrl, profileName);
        return;
      }

      const singleTrack: StreamTrack = {
        id: favCh.favId,
        label: favCh.channelLabel,
        lang: 'ES',
        sourceUrl: favCh.channelUrl,
        resolverType: favResolver,
        resolvedStreamUrl: data.streamUrl,
      };

      const nextState: VideoState = {
        mode: data.mode || 'hls',
        url: data.streamUrl,
        rawSourceUrl: favCh.channelUrl,
        title: favCh.title || favCh.channelLabel,
        subtitle: `${favCh.competition} · ${favCh.channelLabel}`,
        currentTime: 0,
        isPlaying: true,
        isLive: true,
        tracks: [singleTrack],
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
    } catch (err: unknown) {
      if (isAbortError(err) || reqSeq !== extractionReqSeqRef.current) return;
      setExtractionError('No se pudo conectar con el canal favorito.');
    } finally {
      if (reqSeq === extractionReqSeqRef.current) {
        isExtractingRef.current = false;
        setIsExtracting(false);
        setLoadingItemId(null);
      }
    }
  };

  const trackAndQueueHandlers = createTrackAndQueuePlaybackHandlers(ctx, {
    ...vodHandlers,
    handlePlaySportsMatch,
  });

  return {
    handlePlaySportsMatch,
    handlePlayTdtChannel,
    handlePlayFavoriteChannel,
    ...trackAndQueueHandlers,
  };
}
