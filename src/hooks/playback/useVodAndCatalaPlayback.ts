import { detectVodAudioLanguage } from '../../../shared/vodAudioLanguage';
import { movieRequest } from '../../utils/movieRequest';
import { socketService } from '../../services/socket';
import { playCinemaSound } from '../../utils/haptics';
import {
  addWatchHistoryItem,
  canonicalizeHistoryItemId,
  sanitizeItemKey,
} from '../../utils/storage';
import { upsertCloudWatchHistory } from '../../services/userCloudSync';
import { isAbortError } from '../../utils/appSessionHelpers';
import { fetchVodSearchJson } from '../../utils/safeFetchJson';
import { VOD_CLIENT_SEARCH_TIMEOUT_MS } from '../../../shared/playbackRequestTiming';
import { resolveHistoryEpisodeOnceWithRetry } from './resumeEpisodeRetry';
import {
  normalizeAndValidateVideoSource,
  resolvePlaybackModeFromTrack,
} from '../../utils/videoPlaybackStateMachine';
import { sanitizeSavedResumeSec } from '../../components/player/playerAutoNextGuard';
import type { ActiveMovieContext } from '../../components/MoviePlaybackDock';
import type {
  CatalogMovie,
  StreamTrack,
  TvEpisodeItem,
  TvSeriesDetails,
  VideoState,
  WatchHistoryItem,
} from '../../types';
import type { PlaybackCoreContext } from './playbackTypes';

import { useEpisodeAndCatalaPlayback } from './useEpisodeAndCatalaPlayback';
import { useClipboxPlayback } from './useClipboxPlayback';

// Bind the active index to the actual resolved media, never to an unrelated first row.
function chooseVodSource(data: {
  streamUrl?: string; tracks?: StreamTrack[]; mode?: VideoState['mode'];
  languageFallbackUsed?: boolean; resolvedLang?: string; resolvedLabel?: string;
}, requested: string) {
  const tracks = data.tracks || [];
  const targetMode = data.mode || 'hls';
  const lang = detectVodAudioLanguage(requested) || requested.toUpperCase();
  const index = tracks.findIndex(t => t.resolvedStreamUrl === data.streamUrl || t.sourceUrl === data.streamUrl);
  const primaryLang = detectVodAudioLanguage(tracks[index]?.lang || data.resolvedLang, tracks[index]?.label || data.resolvedLabel);
  const primary = normalizeAndValidateVideoSource(data.streamUrl, targetMode);
  const buildPrimarySelection = (usedFallbackLang: boolean) => {
    if (!primary.valid) return null;
    if (index < 0 && tracks.length && (targetMode === 'hls' || targetMode === 'direct')) {
      const current: StreamTrack = {
        id: 'resolved-primary', label: data.resolvedLabel || data.resolvedLang || 'Principal',
        lang: primaryLang || data.resolvedLang || '', sourceUrl: primary.normalizedUrl, resolvedStreamUrl: primary.normalizedUrl,
        resolverType: targetMode === 'hls' ? 'direct_hls' : 'direct_mp4',
      };
      return {
        tracks: [current, ...tracks],
        targetMode,
        resolvedUrl: primary.normalizedUrl,
        activeIdx: 0,
        usedFallbackLang,
        resolvedLang: data.resolvedLang || primaryLang || '',
      };
    }
    return {
      tracks,
      targetMode,
      resolvedUrl: primary.normalizedUrl,
      activeIdx: Math.max(0, index),
      usedFallbackLang,
      resolvedLang: primaryLang || data.resolvedLang || '',
    };
  };

  if (primary.valid && !data.languageFallbackUsed && (!primaryLang || primaryLang.toUpperCase() === lang)) {
    return buildPrimarySelection(false);
  }
  // An extractor page URL is not playable media. Only consider already resolved alternatives.
  for (const [activeIdx, t] of tracks.entries()) {
    if ((detectVodAudioLanguage(t.lang, t.label) || t.lang?.toUpperCase()) !== lang || !t.resolvedStreamUrl || t.resolvedStreamUrl === data.streamUrl) continue;
    const mode = resolvePlaybackModeFromTrack(t, targetMode);
    const check = normalizeAndValidateVideoSource(t.resolvedStreamUrl, mode);
    if (check.valid) {
      return {
        tracks,
        targetMode: mode,
        resolvedUrl: check.normalizedUrl,
        activeIdx,
        usedFallbackLang: false,
        resolvedLang: lang,
      };
    }
  }
  // If the requested language has no active source for this episode/movie, play the verified fallback stream instead of failing.
  return buildPrimarySelection(true);
}


export function useVodAndCatalaPlayback(ctx: PlaybackCoreContext) {
  const {
    opts,
    extractionReqSeqRef,
    activeHistoryIdRef,
    beginMediaExtraction,
    clearExtractionSnapshot,
    showLanguageNotice,
    setExtractionLabel,
    setExtractionError,
    setLoadingItemId,
    findSavedResumeSec,
    commitVideoStateSync,
  } = ctx;

  const {
    sessionMode,
    profileName,
    canChangeMedia,
    hostId,
    participants,
    isNestedSandboxFrame,
    setVideoState,
    videoStateUrlRef,
    watchHistoryRef,
    setWatchHistory,
    setIsExtracting,
    isExtractingRef,
    setActiveSportsMatch,
    setActiveMatchDetails,
    setActiveMovieContext,
    setCatalogSection,
    setMobileTab,
    showHostLockNotice,
    scrollDesktopToPlayer,
  } = opts;

  const episodeAndCatala = useEpisodeAndCatalaPlayback(ctx);
  const clipboxPlayback = useClipboxPlayback(ctx);

  const handlePlayMovie = async (
    movie: CatalogMovie,
    preferLang: string = 'ES',
    startOrOpts?: number | { startAtSec?: number; forceSpanish?: boolean }
  ) => {
    if (!canChangeMedia) {
      showHostLockNotice(participants.find((p) => p.id === hostId)?.name);
      return;
    }
    const startAtOverrideSec =
      typeof startOrOpts === 'number' ? startOrOpts : startOrOpts?.startAtSec;
    const forceSpanish =
      typeof startOrOpts === 'object' && startOrOpts !== null
        ? Boolean(startOrOpts.forceSpanish)
        : false;
    const langFullLabelMap: Record<string, string> = {
      ES: 'Castellano (España)', CAT: 'Català', LAT: 'Español Latino', VOSE: 'Subtitulado (VOSE)',
      EN: 'Inglés Original (EN)', NL: 'Flamenco (Vlaams)', FR: 'Francés (FR)',
      AR: 'Árabe (AR)', ZH: 'Chino (中文)', RIF: 'Tarifit (Riffian)',
    };
    const requestedLangName = langFullLabelMap[preferLang] || preferLang || 'Español HD';

    const histId = canonicalizeHistoryItemId({
      id: movie.id,
      mediaType: 'movie',
      tmdbId: movie.tmdbId,
    });
    const resumeAtSec =
      startAtOverrideSec !== undefined ? startAtOverrideSec : findSavedResumeSec(histId);

    const { reqSeq, signal } = beginMediaExtraction();

    setActiveSportsMatch(null);
    setActiveMatchDetails(null);
    setVideoState((prev) => (prev.seriesMeta ? { ...prev, seriesMeta: undefined } : prev));
    setActiveMovieContext({
      tmdbId: movie.tmdbId,
      title: movie.title,
      year: movie.year,
      poster: movie.poster,
      backdrop: movie.backdrop,
      overview: movie.overview,
      preferLang: preferLang as ActiveMovieContext['preferLang'],
    });
    scrollDesktopToPlayer();
    setIsExtracting(true);
    isExtractingRef.current = true;
    setLoadingItemId(movie.id);
    setExtractionError(null);
    setExtractionLabel(
      forceSpanish
        ? `${movie.title} · Forzando búsqueda en Castellano (ES)...`
        : resumeAtSec > 5
        ? `${movie.title} · Reanudando en ${requestedLangName}...`
        : `${movie.title} · Preparando ${requestedLangName}...`
    );

    try {
      const params = movieRequest(movie, preferLang, isNestedSandboxFrame, forceSpanish);
      const { ok: resOk, data, error: jsonErr } = await fetchVodSearchJson<{
        success?: boolean;
        streamUrl?: string;
        error?: string;
        mode?: VideoState['mode'];
        tracks?: StreamTrack[];
        resolvedLabel?: string;
        languageFallbackUsed?: boolean;
        resolvedLang?: string;
        subtitles?: VideoState['subtitles'];
      }>(`/api/extract/stream?${params.toString()}`, { signal, timeoutMs: VOD_CLIENT_SEARCH_TIMEOUT_MS, retries: 1 });
      if (reqSeq !== extractionReqSeqRef.current) return;

      if (!resOk || !data?.success || !data?.streamUrl) {
        const errMsg = data?.error || jsonErr || 'No se pudo cargar esta película en este momento.';
        setExtractionError(errMsg);
        return;
      }

      if (data.mode === 'cloud') {
        clearExtractionSnapshot();
        if (sessionMode === 'solo') {
          setExtractionError('Esta fuente externa requiere sala en directo. Pulsa «Ver con amigos» o cambia de pista.');
          return;
        }
        socketService.startCloudBrowser(data.streamUrl, profileName);
        return;
      }

      const selection = chooseVodSource(data, preferLang);
      if (!selection) {
        setExtractionError('No se encontró una fuente válida para esta película. Prueba otra opción.');
        return;
      }
      if (selection.usedFallbackLang && selection.resolvedLang) {
        showLanguageNotice({
          type: 'warning',
          title: `Reproduciendo en ${selection.resolvedLang}`,
          subtitle: 'Único idioma disponible actualmente para esta película.',
        });
      }
      const { tracks, targetMode, resolvedUrl, activeIdx } = selection;
      const activeTrack = tracks[activeIdx];
      const activeLabel = activeTrack?.label || data.resolvedLabel || requestedLangName;
      activeHistoryIdRef.current = histId;

      const nextState: VideoState = {
        mode: resolvePlaybackModeFromTrack(activeTrack, targetMode),
        url: resolvedUrl,
        rawSourceUrl:
          movie.bingetrixUrl || movie.movidyUrl || movie.gnulaUrl || movie.vestUrl || movie.id,
        title: movie.title,
        subtitle: `${movie.year || 'HD'} · ${activeLabel}`,
        poster: movie.poster,
        backdrop: movie.backdrop,
        currentTime: resumeAtSec,
        isPlaying: true,
        isLive: false,
        tracks,
        activeTrackIndex: activeIdx,
        subtitles: Array.isArray(data.subtitles) ? data.subtitles : undefined,
        vodHints: { year: params.get("year") || undefined, origTitle: params.get("origTitle") || undefined },
        tmdbId: movie.tmdbId,
        seriesMeta: undefined,
        lastUpdated: Date.now(),
        updatedBy: profileName,
      };

      const { list, item } = addWatchHistoryItem({
        id: histId,
        mediaType: 'movie',
        tmdbId: movie.tmdbId,
        title: movie.title,
        subtitle: `${movie.year || 'HD'} · ${activeLabel}`,
        poster: movie.poster,
        backdrop: movie.backdrop || movie.poster,
        year: movie.year,
        preferLang: preferLang as WatchHistoryItem['preferLang'],
        bingetrixUrl: movie.bingetrixUrl,
        movidyUrl: movie.movidyUrl,
        gnulaUrl: movie.gnulaUrl,
        vestUrl: movie.vestUrl,
        resumeTimeSec: resumeAtSec,
      });
      setWatchHistory(list);
      upsertCloudWatchHistory(item).catch(() => {});

      clearExtractionSnapshot();
      videoStateUrlRef.current = nextState.url;
      setVideoState(nextState);
      commitVideoStateSync('change_url', nextState);
      playCinemaSound('play');
    } catch (err: unknown) {
      if (isAbortError(err) || reqSeq !== extractionReqSeqRef.current) return;
      setExtractionError('Error de red al conectar con el motor RiffanTV.');
    } finally {
      if (reqSeq === extractionReqSeqRef.current) {
        isExtractingRef.current = false;
        setIsExtracting(false);
        setLoadingItemId(null);
      }
    }
  };

  const handlePlaySeriesEpisode = async (
    series: TvSeriesDetails,
    episode: TvEpisodeItem,
    preferLang: string,
    startOrOpts?: number | { startAtSec?: number; forceSpanish?: boolean }
  ) => {
    if (!canChangeMedia) {
      showHostLockNotice(participants.find((p) => p.id === hostId)?.name);
      return;
    }
    const startAtOverrideSec =
      typeof startOrOpts === 'number' ? startOrOpts : startOrOpts?.startAtSec;
    const forceSpanish =
      typeof startOrOpts === 'object' && startOrOpts !== null
        ? Boolean(startOrOpts.forceSpanish)
        : false;
    const seriesIdentity = series.tmdbId > 0 ? String(series.tmdbId) : (series.title || 'series');
    const epLoadId = sanitizeItemKey(
      `tv-${seriesIdentity}-${episode.seasonNumber}-${episode.episodeNumber}`
    );
    const resumeAtSec =
      startAtOverrideSec !== undefined ? startAtOverrideSec : findSavedResumeSec(epLoadId);

    const { reqSeq, signal } = beginMediaExtraction();

    setActiveSportsMatch(null);
    setActiveMatchDetails(null);
    setActiveMovieContext(null);
    scrollDesktopToPlayer();
    setIsExtracting(true);
    isExtractingRef.current = true;
    setLoadingItemId(epLoadId);
    setExtractionError(null);

    const epCode = `${episode.seasonNumber}x${String(episode.episodeNumber).padStart(2, '0')}`;
    const optimisticTitle = `${series.title} · ${epCode}${
      episode.title ? ` · ${episode.title}` : ''
    }`;
    const currentSeasonSummary = series.seasons?.find(
      (s) => s.seasonNumber === episode.seasonNumber
    );

    setVideoState((prev) => ({
      ...prev,
      title: optimisticTitle,
      seriesMeta: {
        tmdbId: series.tmdbId,
        seriesTitle: series.title,
        preferredAudioLang: detectVodAudioLanguage(preferLang) || 'ES',
        season: episode.seasonNumber,
        episode: episode.episodeNumber,
        episodeTitle: episode.title,
        overview: episode.overview,
        totalEpisodesInSeason:
          currentSeasonSummary?.episodeCount || series.episodes?.length || 1,
        totalSeasons: series.seasons?.length || 1,
        poster: episode.still || series.poster,
        backdrop: episode.still || series.backdrop,
      },
      url: '',
      rawSourceUrl: epLoadId,
      backupStreamUrl: undefined,
      subtitle: undefined,
      tracks: [],
      activeTrackIndex: 0,
      subtitles: undefined,
      verification: undefined,
      manualTrackSelectedAt: undefined,
      isLive: false,
      channelId: undefined,
      mode: prev.mode !== 'idle' && Boolean(prev.seriesMeta) ? prev.mode : 'idle',
      currentTime: 0,
      duration: 0,
      isPlaying: false,
      poster: episode.still || series.poster || prev.poster,
      backdrop: episode.still || series.backdrop || prev.backdrop,
    }));

    setExtractionLabel(
      forceSpanish
        ? `${series.title} (${episode.seasonNumber}x${String(episode.episodeNumber).padStart(
            2,
            '0'
          )}) · Forzando búsqueda en Castellano (ES)...`
        : `${series.title} (${episode.seasonNumber}x${String(episode.episodeNumber).padStart(
            2,
            '0'
          )}) · ${resumeAtSec > 5 ? 'Reanudando...' : 'Buscando una fuente de vídeo…'}`
    );

    try {
      const params = new URLSearchParams({
        mediaType: 'tv',
        ...(series.tmdbId > 0 ? { tmdbId: String(series.tmdbId) } : {}),
        season: String(episode.seasonNumber),
        episode: String(episode.episodeNumber),
        ...(series.movidyUrl ? { movidyUrl: series.movidyUrl } : {}),
        ...(series.gnulaUrl ? { gnulaUrl: series.gnulaUrl } : {}),
        ...(series.vestUrl ? { vestUrl: series.vestUrl } : {}),
        preferLang,
        title: series.title,
        ...(series.originalTitle ? { origTitle: series.originalTitle } : {}),
        ...(series.year && /^\d{4}$/.test(series.year) ? { year: series.year } : {}),
        episodeTitle: episode.title || '',
        ...(isNestedSandboxFrame ? { sandboxed: '1' } : {}),
        ...(forceSpanish ? { force: '1', forceSpanish: '1' } : {}),
      });
      const { ok: resOk, data, error: jsonErr } = await fetchVodSearchJson<{
        success?: boolean;
        streamUrl?: string;
        error?: string;
        unreleased?: boolean;
        mode?: VideoState['mode'];
        tracks?: StreamTrack[];
        resolvedLabel?: string;
        languageFallbackUsed?: boolean;
        resolvedLang?: string;
        subtitles?: VideoState['subtitles'];
      }>(`/api/extract/stream?${params.toString()}`, { signal, timeoutMs: VOD_CLIENT_SEARCH_TIMEOUT_MS, retries: 1 });
      if (reqSeq !== extractionReqSeqRef.current) return;

      if (!resOk || !data?.success || !data?.streamUrl) {
        const errMsg = data?.error || jsonErr || 'Este episodio aún no tiene señal directa disponible.';
        setExtractionError(errMsg);
        return;
      }

      if (data.mode === 'cloud') {
        clearExtractionSnapshot();
        if (sessionMode === 'solo') {
          setExtractionError('Este episodio requiere sala en directo. Pulsa «Ver con amigos» o prueba otra fuente.');
          return;
        }
        socketService.startCloudBrowser(data.streamUrl, profileName);
        return;
      }

      const selection = chooseVodSource(data, preferLang);
      if (!selection) {
        setExtractionError('No se encontró una fuente válida para este episodio. Prueba otro idioma.');
        return;
      }
      if (selection.usedFallbackLang && selection.resolvedLang) {
        showLanguageNotice({
          type: 'warning',
          title: `Episodio disponible en ${selection.resolvedLang}`,
          subtitle: 'Reproduciendo esta pista activa automáticamente.',
        });
      }
      const { tracks, targetMode, resolvedUrl, activeIdx } = selection;
      activeHistoryIdRef.current = epLoadId;

      const nextState: VideoState = {
        mode: resolvePlaybackModeFromTrack(tracks[activeIdx], targetMode),
        url: resolvedUrl,
        rawSourceUrl: epLoadId,
        title: `${series.title} · ${episode.seasonNumber}x${String(episode.episodeNumber).padStart(
          2,
          '0'
        )}`,
        subtitle: `${episode.title} · ${tracks[activeIdx]?.label || preferLang}`,
        poster: series.poster,
        backdrop: episode.still || series.backdrop,
        currentTime: resumeAtSec,
        isPlaying: true,
        isLive: false,
        tracks,
        activeTrackIndex: activeIdx,
        subtitles: Array.isArray(data.subtitles) ? data.subtitles : undefined,
        vodHints: { year: params.get("year") || undefined, origTitle: params.get("origTitle") || undefined },
        tmdbId: series.tmdbId,
        seriesMeta: {
          tmdbId: series.tmdbId,
          seriesTitle: series.title,
          preferredAudioLang: detectVodAudioLanguage(preferLang) || 'ES',
          season: episode.seasonNumber,
          episode: episode.episodeNumber,
          episodeTitle: episode.title,
          totalEpisodesInSeason: currentSeasonSummary?.episodeCount || series.episodes.length,
          totalSeasons: series.seasons.length,
          poster: series.poster,
          backdrop: series.backdrop,
        },
        lastUpdated: Date.now(),
        updatedBy: profileName,
      };

      const { list, item } = addWatchHistoryItem({
        id: epLoadId,
        mediaType: 'tv',
        tmdbId: series.tmdbId,
        title: series.title,
        subtitle: `${episode.seasonNumber}x${String(episode.episodeNumber).padStart(2, '0')} · ${
          episode.title
        }`,
        poster: series.poster,
        backdrop: episode.still || series.backdrop || series.poster,
        year: series.year,
        season: episode.seasonNumber,
        episode: episode.episodeNumber,
        episodeTitle: episode.title,
        preferLang: preferLang as WatchHistoryItem['preferLang'],
        resumeTimeSec: resumeAtSec,
      });
      setWatchHistory(list);
      upsertCloudWatchHistory(item).catch(() => {});

      clearExtractionSnapshot();
      videoStateUrlRef.current = nextState.url;
      setVideoState(nextState);
      commitVideoStateSync('change_url', nextState);
      playCinemaSound('play');

      // Low-priority background pre-extraction of E+1 so "Siguiente episodio" hits server cache instantly
      const totalEpsInSeason = currentSeasonSummary?.episodeCount || series.episodes.length || 0;
      const nextEpNum = episode.episodeNumber + 1;
      if (series.tmdbId && (!totalEpsInSeason || nextEpNum <= totalEpsInSeason)) {
        const nextParams = new URLSearchParams({
          mediaType: 'tv',
          tmdbId: String(series.tmdbId),
          season: String(episode.seasonNumber),
          episode: String(nextEpNum),
          preferLang,
          title: series.title,
          ...(series.originalTitle ? { origTitle: series.originalTitle } : {}),
          ...(series.year && /^\d{4}$/.test(series.year) ? { year: series.year } : {}),
          ...(series.movidyUrl ? { movidyUrl: series.movidyUrl } : {}),
          ...(series.gnulaUrl ? { gnulaUrl: series.gnulaUrl } : {}),
          ...(series.vestUrl ? { vestUrl: series.vestUrl } : {}),
          ...(isNestedSandboxFrame ? { sandboxed: '1' } : {}),
          prefetch: '1',
        });
        window.setTimeout(() => {
          fetch(`/api/extract/stream?${nextParams.toString()}`, { priority: 'low' }).catch(() => {});
        }, 1600);
      }
    } catch (err: unknown) {
      if (isAbortError(err) || reqSeq !== extractionReqSeqRef.current) return;
      setExtractionError('Error al conectar con el episodio seleccionado.');
    } finally {
      if (reqSeq === extractionReqSeqRef.current) {
        isExtractingRef.current = false;
        setIsExtracting(false);
        setLoadingItemId(null);
      }
    }
  };

  const handleReplayHistoryItem = async (item: WatchHistoryItem, forceRestart = false) => {
    if (!canChangeMedia) {
      showHostLockNotice(participants.find((p) => p.id === hostId)?.name);
      return;
    }
    const resumeAtSec = forceRestart
      ? 0
      : sanitizeSavedResumeSec(item.resumeTimeSec, item.durationSec);

    if (item.mediaType === 'tv' && item.tmdbId && item.season && item.episode) {
      const epLoadId = sanitizeItemKey(`tv-${item.tmdbId}-${item.season}-${item.episode}`);
      const { reqSeq, signal } = beginMediaExtraction();
      scrollDesktopToPlayer();
      setIsExtracting(true);
      isExtractingRef.current = true;
      setLoadingItemId(item.id);
      setExtractionError(null);
      setExtractionLabel(
        `${item.title} (${item.season}x${String(item.episode).padStart(2, '0')}) · ${
          resumeAtSec > 5 ? 'Reanudando en el punto exacto...' : 'Cargando...'
        }`
      );

      try {
        const params = new URLSearchParams({
          mediaType: 'tv',
          tmdbId: String(item.tmdbId),
          season: String(item.season),
          episode: String(item.episode),
          preferLang: item.preferLang || 'ES',
          title: item.title,
          episodeTitle: item.episodeTitle || '',
          ...(item.year && /^(?:19|20)\d{2}$/.test(String(item.year)) ? { year: String(item.year) } : {}),
          ...(isNestedSandboxFrame ? { sandboxed: '1' } : {}),
        });
        const { ok: resOk, data, error: jsonErr } = await resolveHistoryEpisodeOnceWithRetry<{
          success?: boolean;
          streamUrl?: string;
          error?: string;
          unreleased?: boolean;
          languageFallbackUsed?: boolean;
          resolvedLang?: string;
          mode?: VideoState['mode'];
          tracks?: StreamTrack[];
          subtitles?: VideoState['subtitles'];
        }>(`/api/extract/stream?${params.toString()}`, signal, () => {
          if (reqSeq === extractionReqSeqRef.current) setExtractionLabel(`${item.title} · Preparando reproducción...`);
        });
        if (reqSeq !== extractionReqSeqRef.current) return;
        if (!resOk || !data?.success || !data?.streamUrl) {
          setExtractionError(data?.unreleased ? (data.error || 'Este episodio aún no se ha estrenado.') : (data?.error || jsonErr || 'No se pudo cargar el episodio. Tu progreso sigue guardado.'));
          
          return;
        }
        if (data.mode === 'cloud') {
          clearExtractionSnapshot();
          if (sessionMode === 'solo') {
            setExtractionError('Este episodio requiere sala en directo. Pulsa «Ver con amigos» para verlo en Cloud HD.');
            return;
          }
          socketService.startCloudBrowser(data.streamUrl, profileName);
          return;
        }

        const selection = chooseVodSource(data, item.preferLang || 'ES');
        if (!selection) {
          setExtractionError('No se encontró una fuente válida en el idioma elegido. Prueba otro idioma.');
          return;
        }
        const { tracks, targetMode, resolvedUrl, activeIdx } = selection;
        setActiveSportsMatch(null);
        setActiveMatchDetails(null);
        setActiveMovieContext(null);
        activeHistoryIdRef.current = epLoadId;

        const nextState: VideoState = {
          mode: resolvePlaybackModeFromTrack(tracks[activeIdx], targetMode),
          url: resolvedUrl,
          rawSourceUrl: epLoadId,
          title: `${item.title} · ${item.season}x${String(item.episode).padStart(2, '0')}`,
          subtitle: item.episodeTitle || tracks[activeIdx]?.label || item.preferLang,
          poster: item.poster,
          backdrop: item.backdrop || item.poster,
          currentTime: resumeAtSec,
          isPlaying: true,
          isLive: false,
          tracks,
          activeTrackIndex: activeIdx,
          subtitles: Array.isArray(data.subtitles) ? data.subtitles : undefined,
          tmdbId: item.tmdbId,
          seriesMeta: {
            tmdbId: item.tmdbId,
            seriesTitle: item.title,
            preferredAudioLang: detectVodAudioLanguage(item.preferLang) || 'ES',
            season: item.season,
            episode: item.episode,
            episodeTitle: item.episodeTitle,
            poster: item.poster,
            backdrop: item.backdrop,
          },
          lastUpdated: Date.now(),
          updatedBy: profileName,
        };

        const { list, item: updatedHist } = addWatchHistoryItem({
          ...item,
          id: epLoadId,
          resumeTimeSec: resumeAtSec,
        });
        setWatchHistory(list);
        upsertCloudWatchHistory(updatedHist).catch(() => {});

        clearExtractionSnapshot();
        videoStateUrlRef.current = nextState.url;
        setVideoState(nextState);
        commitVideoStateSync('change_url', nextState);
        playCinemaSound('play');
      } catch (err: unknown) {
        if (isAbortError(err) || reqSeq !== extractionReqSeqRef.current) return;
        setExtractionError('Error al reanudar el episodio del historial.');
      } finally {
        if (reqSeq === extractionReqSeqRef.current) {
          isExtractingRef.current = false;
          setIsExtracting(false);
          setLoadingItemId(null);
        }
      }
      return;
    }

    await handlePlayMovie(
      {
        id: item.id,
        tmdbId: item.tmdbId,
        title: item.title,
        year: item.year || 'HD',
        rating: '',
        overview: '',
        poster: item.poster,
        backdrop: item.backdrop || item.poster,
        bingetrixUrl: item.bingetrixUrl,
        movidyUrl: item.movidyUrl,
        gnulaUrl: item.gnulaUrl,
        vestUrl: item.vestUrl,
        languages: [],
      },
      item.preferLang || 'ES',
      resumeAtSec
    );
  };

  const handlePlayFromProfileCatalog = async (item: CatalogMovie) => {
    if (item.mediaType === 'tv') {
      const savedSeriesEp = watchHistoryRef.current.find(
        (h) => h.mediaType === 'tv' && h.tmdbId && h.tmdbId === item.tmdbId
      );
      if (savedSeriesEp) {
        await handleReplayHistoryItem(savedSeriesEp, false);
        return;
      }
      if (item.tmdbId) {
        await handleReplayHistoryItem(
          {
            id: sanitizeItemKey(`tv-${item.tmdbId}-1-1`),
            mediaType: 'tv',
            tmdbId: item.tmdbId,
            title: item.title,
            subtitle: '1x01 · Episodio 1',
            poster: item.poster,
            backdrop: item.backdrop || item.poster,
            year: item.year,
            season: 1,
            episode: 1,
            episodeTitle: 'Episodio 1',
            preferLang: 'ES',
            watchedAt: Date.now(),
          },
          true
        );
        return;
      }
      setCatalogSection('series');
      setMobileTab('movies');
      return;
    }
    await handlePlayMovie(item, 'ES');
  };

  return {
    handlePlayMovie,
    handlePlaySeriesEpisode,
    handleReplayHistoryItem,
    handlePlayFromProfileCatalog,
    ...episodeAndCatala,
    ...clipboxPlayback,
  };
}
