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
  tracks: Array<{ id?: string; label?: string; lang?: string; sourceUrl: string; resolverType?: string }>;
  signal: AbortSignal;
}): Promise<{
  ok: boolean;
  selectedTrackIndex: number;
  backupStreamUrl?: string | null;
  discardedTrackUrls?: string[];
  verification?: PreplayVerificationPayload;
  error?: string;
}> {
  try {
    const res = await fetch('/api/verify/preplay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        channelId: opts.channelId,
        channelName: opts.channelName,
        preferLang: opts.preferLang || 'ES',
        expectedProgram: opts.expectedProgram || '',
        tracks: opts.tracks,
      }),
      signal: opts.signal,
    });
    const json = await res.json().catch(() => null);
    const discardedTrackUrls = Array.isArray(json?.discardedTrackUrls)
      ? (json.discardedTrackUrls as string[])
      : [];
    const backupStreamUrl =
      typeof json?.backupStreamUrl === 'string' && json.backupStreamUrl.trim()
        ? json.backupStreamUrl.trim()
        : null;
    if (!res.ok || !json?.success) {
      return {
        ok: false,
        selectedTrackIndex: 0,
        backupStreamUrl,
        discardedTrackUrls,
        verification: json?.verification,
        error: json?.error,
      };
    }
    return {
      ok: true,
      selectedTrackIndex: typeof json.selectedTrackIndex === 'number' ? json.selectedTrackIndex : 0,
      backupStreamUrl,
      discardedTrackUrls,
      verification: json.verification,
    };
  } catch {
    return { ok: true, selectedTrackIndex: 0 };
  }
}

function reportLiveQoeFailure(sourceUrl: string): void {
  if (!sourceUrl) return;
  fetch('/api/metrics/qoe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      platform: 'web',
      startupMs: 0,
      rebufferCount: 0,
      rebufferMs: 0,
      stallFailoverUsed: true,
      sourceUrl,
      failed: true,
    }),
  }).catch(() => {});
}

function isInstantDirectTdtStream(sourceUrl: string, resolverType: string): boolean {
  if (!sourceUrl) return false;
  if (
    /^\/api\/(?:hls-proxy|iptv\/live|dvb-live|vod-manifest|providers\/live|belix\/stream)/i.test(
      sourceUrl
    )
  ) {
    return true;
  }
  if (
    resolverType === 'tdt_hls' &&
    /^https:\/\/([^/]*\.)?(rtvelivestream\.rtve\.es|3catdirectes\.cat|eitb\.eus)\//i.test(
      sourceUrl
    )
  ) {
    return true;
  }
  return false;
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
    allowSameMatchMirrorFallback = true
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

    try {
      const sportsResolver = channel.resolverType || 'sports_channel';
      let data: {
        success?: boolean;
        streamUrl?: string;
        mode?: VideoState['mode'] | 'cloud';
        canUseCloudBrowser?: boolean;
        error?: string;
      } | null = null;
      let resOk = false;

      if (channel.resolvedStreamUrl) {
        data = { success: true, streamUrl: channel.resolvedStreamUrl, mode: 'hls' };
        resOk = true;
      } else {
        const cachedSports = getCachedClientExtract(sportsResolver, channel.sourceUrl);
        if (cachedSports) {
          data = { success: true, streamUrl: cachedSports.streamUrl, mode: cachedSports.mode || 'hls' };
          resOk = true;
        } else {
          const params = new URLSearchParams({
            url: channel.sourceUrl,
            resolverType: sportsResolver,
            title: match.title,
          });
          const res = await fetch(`/api/extract/stream?${params.toString()}`, { signal });
          resOk = res.ok;
          data = await res.json().catch(() => null);
          if (resOk && data?.success && data.streamUrl && data.mode !== 'cloud') {
            setCachedClientExtract(sportsResolver, channel.sourceUrl, data.streamUrl, data.mode);
          }
        }
      }
      if (reqSeq !== extractionReqSeqRef.current) return;

      if (!resOk || !data?.success || !data?.streamUrl) {
        reportLiveQoeFailure(channel.sourceUrl);
        if (allowSameMatchMirrorFallback && match.channels.length > 1) {
          const nextFailed = new Set(failedIndices);
          nextFailed.add(channelIndex);
          const remaining = match.channels
            .map((ch, idx) => ({ ch, idx }))
            .filter(({ idx }) => !nextFailed.has(idx));
          const satCandidate =
            remaining.find(({ ch }) =>
              /streamxhd|\/api\/(?:belix|providers|iptv)\/|\.m3u8(\?|$)/i.test(ch.sourceUrl || '')
            ) ||
            remaining.find(({ ch }) =>
              /sat|1080p|dazn|\.m3u8|pig\.footunder/i.test(`${ch.label || ''} ${ch.sourceUrl || ''}`)
            );
          const nextIdx = satCandidate ? satCandidate.idx : (remaining[0]?.idx ?? -1);
          if (nextIdx !== -1) {
            await handlePlaySportsMatch(match, nextIdx, nextFailed, extraction, true);
            return;
          }
        }

        if (
          data?.canUseCloudBrowser === false ||
          /footunder\.online|tilinhd|streamxhd|rojadirectv/i.test(channel.sourceUrl)
        ) {
          setExtractionError(
            data?.error ||
              `La señal "${channel.label}" de ${match.title} no está disponible en este momento. Elige otra opción del partido o canal.`
          );
          return;
        }

        setExtractionError(
          data?.error ||
            `La señal "${channel.label}" no responde en este instante. Prueba otra opción disponible.`
        );
        return;
      }

      if (data.mode === 'cloud') {
        if (/footunder\.online|tilinhd|streamxhd/i.test(data.streamUrl || channel.sourceUrl)) {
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

      setExtractionLabel(`${match.title} · Verificando señal, idioma y Guía TV...`);
      const sportsPrecheck = await verifyChannelPreplay({
        channelName: channel.label,
        preferLang: channel.lang || 'ES',
        expectedProgram: match.is247Channel ? '' : match.title,
        tracks: [
          {
            id: channel.id,
            label: channel.label,
            lang: channel.lang || 'ES',
            sourceUrl: data.streamUrl,
            resolverType: data.mode === 'hls' ? 'tdt_hls' : sportsResolver,
          },
        ],
        signal,
      });
      if (reqSeq !== extractionReqSeqRef.current) return;
      if (!sportsPrecheck.ok) {
        reportLiveQoeFailure(channel.sourceUrl);
        if (allowSameMatchMirrorFallback && match.channels.length > 1) {
          const nextFailed = new Set(failedIndices);
          nextFailed.add(channelIndex);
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
            `La señal "${channel.label}" no pasó la verificación de emisión.`
        );
        return;
      }

      const vInfo = sportsPrecheck.verification;
      const epgLiveSuffix = vInfo?.epgCurrentProgram
        ? ` · En guía: ${vInfo.epgCurrentProgram}`
        : '';

      const discardedSet = new Set(sportsPrecheck.discardedTrackUrls || []);
      const baseHealthy = match.channels
        .map((c, idx) => (idx === channelIndex ? { ...c, resolvedStreamUrl: data.streamUrl } : c))
        .filter((c, idx) => !failedIndices.has(idx) && (idx === channelIndex || !discardedSet.has(c.sourceUrl)));
      const healthyChannels = baseHealthy.length > 0 ? baseHealthy : [channel];
      const activeIdxInHealthy = Math.max(
        0,
        healthyChannels.findIndex((c) => c.id === channel.id)
      );
      const instantBackupCandidate = healthyChannels.find((c, idx) => {
        if (idx === activeIdxInHealthy) return false;
        const u = c.resolvedStreamUrl || c.sourceUrl;
        return Boolean(u && u !== data.streamUrl && isInstantDirectTdtStream(u, c.resolverType || 'tdt_hls'));
      });
      const resolvedBackupUrl =
        (sportsPrecheck.backupStreamUrl && sportsPrecheck.backupStreamUrl !== data.streamUrl
          ? sportsPrecheck.backupStreamUrl
          : instantBackupCandidate?.resolvedStreamUrl || instantBackupCandidate?.sourceUrl) ||
        undefined;

      const nextState: VideoState = {
        mode: data.mode || 'hls',
        url: data.streamUrl,
        backupStreamUrl: resolvedBackupUrl,
        rawSourceUrl: channel.sourceUrl,
        title: match.title,
        subtitle: `${match.competition} · ${channel.label}${epgLiveSuffix}`,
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
    const effectiveTdtCh = failedSignals.size === 0 ? mergeCustomTdtTracks(tdtCh) : tdtCh;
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
      const deadHostKey = extractTrackHostKey(chosenSignal.sourceUrl);
      if (deadHostKey) {
        effectiveTdtCh.channels.forEach((sig, idx) => {
          if (extractTrackHostKey(sig.sourceUrl) === deadHostKey) {
            nextFailed.add(idx);
          }
        });
      }
      return nextFailed;
    };

    try {
      let resOk = false;
      let data: {
        success?: boolean;
        streamUrl?: string;
        backupStreamUrl?: string | null;
        discardedTrackUrls?: string[];
        mode?: VideoState['mode'];
        verification?: PreplayVerificationPayload;
        error?: string;
      } | null = null;
      let resolvedSignalIndex = signalIndex;
      let resolvedSignal = chosenSignal;
      let preflightFailed = false;
      const preflightDiscardedUrls = new Set<string>();

      setExtractionLabel(
        `${effectiveTdtCh.name} · Comprobando señal, idioma y Guía TV...`
      );

      if (isInstantDirectTdtStream(chosenSignal.sourceUrl, signalResolver)) {
        const candidateSlice = effectiveTdtCh.channels
          .map((sig, idx) => ({ sig, idx }))
          .filter(({ idx }) => !failedSignals.has(idx));
        const orderedCandidates = [
          ...candidateSlice.filter(({ idx }) => idx === signalIndex),
          ...candidateSlice.filter(({ idx }) => idx !== signalIndex),
        ];
        const preflight = await verifyChannelPreplay({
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
        for (const badUrl of preflight.discardedTrackUrls || []) {
          preflightDiscardedUrls.add(badUrl);
        }
        if (preflight.ok) {
          const picked = orderedCandidates[preflight.selectedTrackIndex] || orderedCandidates[0];
          if (picked) {
            resolvedSignalIndex = picked.idx;
            resolvedSignal = picked.sig;
          }
          resOk = true;
          data = {
            success: true,
            streamUrl: resolvedSignal.sourceUrl,
            backupStreamUrl: preflight.backupStreamUrl || null,
            discardedTrackUrls: preflight.discardedTrackUrls,
            mode: /\.(mp4|mkv|webm)(\?|$)/i.test(resolvedSignal.sourceUrl) ? 'direct' : 'hls',
            verification: preflight.verification,
          };
        } else if (preflightDiscardedUrls.has(resolvedSignal.sourceUrl)) {
          preflightFailed = true;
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
          for (const badUrl of preflight.discardedTrackUrls || []) {
            preflightDiscardedUrls.add(badUrl);
          }
          if (preflight.ok) {
            resOk = true;
            data = {
              success: true,
              streamUrl: cachedTdt.streamUrl,
              backupStreamUrl: preflight.backupStreamUrl || null,
              discardedTrackUrls: preflight.discardedTrackUrls,
              mode: cachedTdt.mode || 'hls',
              verification: preflight.verification,
            };
          } else {
            preflightFailed = true;
          }
        }
      }

      if (!data && !preflightFailed) {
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
        reportLiveQoeFailure(resolvedSignal.sourceUrl);
        if (allowSameChannelBackup && effectiveTdtCh.channels.length > 1) {
          const nextFailed = getNextFailedSet(failedSignals);
          effectiveTdtCh.channels.forEach((sig, idx) => {
            if (preflightDiscardedUrls.has(sig.sourceUrl)) {
              nextFailed.add(idx);
            }
          });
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

      const allMappedTracks: StreamTrack[] = effectiveTdtCh.channels.map((sig, idx) => ({
        id: sig.id,
        label: `${effectiveTdtCh.name} · ${sig.label}`,
        lang: sig.lang || 'ES',
        quality: sig.quality,
        sourceUrl: sig.sourceUrl,
        resolverType: sig.resolverType || 'tdt_hls',
        resolvedStreamUrl: idx === resolvedSignalIndex ? data.streamUrl : undefined,
      }));
      const filteredMappedTracks = allMappedTracks.filter(
        (tr) => tr.sourceUrl === resolvedSignal.sourceUrl || !preflightDiscardedUrls.has(tr.sourceUrl)
      );
      const mappedTracks = filteredMappedTracks.length > 0 ? filteredMappedTracks : allMappedTracks;
      const activeMappedIdx = Math.max(
        0,
        mappedTracks.findIndex(
          (tr) => tr.id === resolvedSignal.id && tr.sourceUrl === resolvedSignal.sourceUrl
        )
      );
      const fallbackInstantTrack = mappedTracks.find((tr, idx) => {
        if (idx === activeMappedIdx) return false;
        const candidateUrl = tr.resolvedStreamUrl || tr.sourceUrl;
        return Boolean(
          candidateUrl &&
            candidateUrl !== data.streamUrl &&
            isInstantDirectTdtStream(candidateUrl, tr.resolverType || 'tdt_hls')
        );
      });
      const resolvedBackupStreamUrl =
        (data.backupStreamUrl && data.backupStreamUrl !== data.streamUrl
          ? data.backupStreamUrl
          : fallbackInstantTrack?.resolvedStreamUrl || fallbackInstantTrack?.sourceUrl) || undefined;

      const nextState: VideoState = {
        mode: data.mode || 'hls',
        url: data.streamUrl,
        backupStreamUrl: resolvedBackupStreamUrl,
        rawSourceUrl: resolvedSignal.sourceUrl,
        title: effectiveTdtCh.name,
        subtitle: verifiedProgramLabel
          ? `En emisión: ${verifiedProgramLabel} · ${effectiveTdtCh.network}${verifiedLangTag}`
          : `TV en Directo · ${effectiveTdtCh.network} · ${resolvedSignal.label}${verifiedLangTag}`,
        currentTime: 0,
        isPlaying: true,
        isLive: true,
        tracks: mappedTracks,
        activeTrackIndex: activeMappedIdx,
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
