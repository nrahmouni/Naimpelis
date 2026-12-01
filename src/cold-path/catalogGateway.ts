import {
  calibrateClock,
  type EpgChannelProgram,
  type EpisodeItem,
  type LiveChannel,
  type LiveMatchEvent,
  type MediaDetailsPayload,
  type MediaItem,
  type SeasonSummary,
  type StreamProtocol,
  type StreamSource,
} from '../core';

interface RawHealthInfo {
  readonly status?: string;
  readonly latencyMs?: number;
}

interface RawTrackRecord {
  readonly id?: string;
  readonly label?: string;
  readonly lang?: string;
  readonly quality?: string;
  readonly sourceUrl?: string;
  readonly resolvedStreamUrl?: string;
  readonly referer?: string;
  readonly resolverType?: string;
  readonly health?: RawHealthInfo;
}

interface RawTdtChannel {
  readonly id: string;
  readonly dial: number;
  readonly name: string;
  readonly shortMark: string;
  readonly network: string;
  readonly category: string;
  readonly quality: string;
  readonly logoUrl?: string;
  readonly channels?: readonly RawTrackRecord[];
}

interface RawEpgSlot {
  readonly title: string;
  readonly startMs: number;
  readonly stopMs: number;
  readonly description?: string;
}

interface RawEpgChannel {
  readonly channelId: string;
  readonly now?: RawEpgSlot | null;
  readonly next?: RawEpgSlot | null;
  readonly progressPct?: number;
}

interface RawFootballMatch {
  readonly id?: string;
  readonly eventId?: string;
  readonly leagueName?: string;
  readonly competition?: string;
  readonly homeTeam?: string;
  readonly awayTeam?: string;
  readonly homeShort?: string;
  readonly awayShort?: string;
  readonly homeLogo?: string;
  readonly awayLogo?: string;
  readonly homeScore?: string | number;
  readonly awayScore?: string | number;
  readonly statusState?: 'live' | 'upcoming' | 'finished';
  readonly statusLabel?: string;
  readonly kickoffMs?: number;
  readonly kickoffIso?: string;
  readonly kickoffTime?: string;
  readonly channels?: readonly RawTrackRecord[];
}

interface RawVodCatalogEntry {
  readonly id?: string;
  readonly tmdbId?: number | string;
  readonly mediaType?: 'movie' | 'tv';
  readonly title: string;
  readonly originalTitle?: string;
  readonly overview?: string;
  readonly poster?: string;
  readonly backdrop?: string;
  readonly year?: string;
  readonly rating?: string;
  readonly quality?: string;
  readonly languages?: readonly string[];
  readonly platform?: string;
  readonly directPlaybackUrl?: string;
  readonly movidyUrl?: string;
  readonly gnulaUrl?: string;
  readonly vestUrl?: string;
  readonly bingetrixUrl?: string;
}

function mapResolverProtocol(resolverType?: string, url?: string): StreamProtocol {
  const cleanType = String(resolverType || '').toLowerCase();
  const cleanUrl = String(url || '').toLowerCase();
  if (cleanType === 'direct_mp4' || /\.(?:mp4|webm|m4v|mov)(?:\?|$)/i.test(cleanUrl)) {
    return 'direct_mp4';
  }
  if (cleanType === 'web_embed' || cleanType === 'cloud_browser' || cleanType === 'youtube') {
    return 'embed';
  }
  if (cleanType === 'tdt_hls' || cleanType === 'direct_hls') {
    return 'iptv_direct';
  }
  return 'hls_live';
}

function mapHealthValue(raw?: string): StreamSource['health'] {
  if (raw === 'up' || raw === 'degraded' || raw === 'down' || raw === 'unknown') {
    return raw;
  }
  return 'unknown';
}

function mapRawTracks(tracks: readonly RawTrackRecord[] | undefined, fallbackId: string): StreamSource[] {
  if (!Array.isArray(tracks)) return [];
  const out: StreamSource[] = [];
  for (let i = 0; i < tracks.length; i += 1) {
    const tr = tracks[i];
    const sourceUrl = String(tr?.resolvedStreamUrl || tr?.sourceUrl || '').trim();
    if (!sourceUrl) continue;
    out.push({
      id: tr.id || `${fallbackId}-tr-${i}`,
      label: tr.label || `Servidor ${i + 1}`,
      lang: tr.lang || 'ES',
      quality: tr.quality || 'HD',
      sourceUrl: tr.sourceUrl || sourceUrl,
      resolvedStreamUrl: tr.resolvedStreamUrl,
      referer: tr.referer,
      protocol: mapResolverProtocol(tr.resolverType, sourceUrl),
      health: mapHealthValue(tr.health?.status),
      latencyMs: typeof tr.health?.latencyMs === 'number' ? tr.health.latencyMs : undefined,
    });
  }
  return out;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  opts?: {
    method?: 'GET' | 'POST';
    body?: unknown;
    timeoutMs?: number;
    signal?: AbortSignal;
  }
): Promise<T> {
  const timeoutMs = opts?.timeoutMs ?? 12_000;
  const ctrl = new AbortController();
  const timer = setTimeout(() => {
    ctrl.abort(new DOMException(`Request timeout after ${timeoutMs}ms`, 'TimeoutError'));
  }, timeoutMs);

  const onParentAbort = () => ctrl.abort(opts?.signal?.reason);
  if (opts?.signal) {
    if (opts.signal.aborted) {
      onParentAbort();
    } else {
      opts.signal.addEventListener('abort', onParentAbort, { once: true });
    }
  }

  try {
    const res = await fetch(url, {
      method: opts?.method ?? 'GET',
      headers: opts?.body ? { 'Content-Type': 'application/json' } : undefined,
      body: opts?.body ? JSON.stringify(opts.body) : undefined,
      signal: ctrl.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} en ${url}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
    opts?.signal?.removeEventListener('abort', onParentAbort);
  }
}

export async function fetchLiveTvCatalog(opts?: {
  signal?: AbortSignal;
}): Promise<{
  channels: LiveChannel[];
  epgByChannelId: Record<string, EpgChannelProgram>;
}> {
  const epgSentMs = Date.now();
  const [tdtResp, epgResp] = await Promise.all([
    fetchJsonWithTimeout<{
      success?: boolean;
      channels?: readonly RawTdtChannel[];
    }>('/api/catalog/tdt?platform=web', { timeoutMs: 12_000, signal: opts?.signal }),
    fetchJsonWithTimeout<{
      success?: boolean;
      serverTimeMs?: number;
      epg?: Record<string, RawEpgChannel>;
    }>('/api/epg/live', { timeoutMs: 8_000, signal: opts?.signal }).catch(() => ({
      serverTimeMs: undefined,
      epg: {} as Record<string, RawEpgChannel>,
    })),
  ]);

  if (typeof epgResp.serverTimeMs === 'number' && epgResp.serverTimeMs > 0) {
    calibrateClock(epgResp.serverTimeMs, epgSentMs, Date.now());
  }

  const rawChannels = Array.isArray(tdtResp.channels) ? tdtResp.channels : [];
  const channels: LiveChannel[] = rawChannels
    .map((ch): LiveChannel => ({
      id: ch.id,
      dial: ch.dial,
      name: ch.name,
      shortMark: ch.shortMark || ch.name.slice(0, 4).toUpperCase(),
      network: ch.network || 'TDT',
      category: ch.category || 'generalistas',
      quality: ch.quality || 'HD',
      logoUrl: ch.logoUrl,
      sources: mapRawTracks(ch.channels, ch.id),
    }))
    .filter((ch) => ch.sources.length > 0);

  const epgByChannelId: Record<string, EpgChannelProgram> = {};
  if (epgResp.epg && typeof epgResp.epg === 'object') {
    for (const [chId, raw] of Object.entries(epgResp.epg)) {
      epgByChannelId[chId] = {
        channelId: raw.channelId || chId,
        now: raw.now ?? undefined,
        next: raw.next ?? undefined,
        progressPct: typeof raw.progressPct === 'number' ? raw.progressPct : 0,
      };
    }
  }

  return { channels, epgByChannelId };
}

export async function fetchFootballBoard(opts?: {
  signal?: AbortSignal;
}): Promise<LiveMatchEvent[]> {
  const data = await fetchJsonWithTimeout<{
    success?: boolean;
    matches?: readonly RawFootballMatch[];
  }>('/api/sports/football-board?lang=ES', {
    timeoutMs: 14_000,
    signal: opts?.signal,
  });

  const rawMatches = Array.isArray(data.matches) ? data.matches : [];
  return rawMatches.map((m, idx): LiveMatchEvent => {
    const eventId = m.eventId || m.id || `match-${idx}`;
    const homeTeam = m.homeTeam || 'Local';
    const awayTeam = m.awayTeam || 'Visitante';
    const kickoffMsFromIso = m.kickoffIso ? Date.parse(m.kickoffIso) : Number.NaN;
    const kickoffUtcMs =
      typeof m.kickoffMs === 'number' && m.kickoffMs > 0
        ? m.kickoffMs
        : Number.isFinite(kickoffMsFromIso)
        ? kickoffMsFromIso
        : Date.now();
    const minMatch = String(m.statusLabel || '').match(/(\d{1,3})/);
    const elapsedMinute =
      m.statusState === 'live' && minMatch ? Number(minMatch[1]) : undefined;

    return {
      eventId,
      leagueName: m.leagueName || m.competition || 'Fútbol',
      homeTeam,
      awayTeam,
      homeShort: m.homeShort || homeTeam.slice(0, 3).toUpperCase(),
      awayShort: m.awayShort || awayTeam.slice(0, 3).toUpperCase(),
      homeLogo: m.homeLogo,
      awayLogo: m.awayLogo,
      homeScore: Number(m.homeScore) || 0,
      awayScore: Number(m.awayScore) || 0,
      statusState: m.statusState || 'upcoming',
      statusLabel: m.statusLabel || '',
      elapsedMinute,
      kickoffUtcMs,
      kickoffTime: m.kickoffTime,
      sources: mapRawTracks(m.channels, eventId),
    };
  });
}

export async function fetchVodCatalog(opts: {
  kind: 'movie' | 'tv';
  page: number;
  query?: string;
  signal?: AbortSignal;
}): Promise<{ items: MediaItem[]; hasMore: boolean }> {
  const params = new URLSearchParams();
  params.set('page', String(Math.max(1, opts.page)));
  if (opts.query?.trim()) {
    params.set('query', opts.query.trim());
  }

  const endpoint =
    opts.kind === 'movie'
      ? `/api/catalog/movies?${params.toString()}`
      : `/api/catalog/series?${params.toString()}`;

  const data = await fetchJsonWithTimeout<{
    success?: boolean;
    movies?: readonly RawVodCatalogEntry[];
    series?: readonly RawVodCatalogEntry[];
    hasMore?: boolean;
  }>(endpoint, { timeoutMs: 14_000, signal: opts.signal });

  const rawList = opts.kind === 'movie' ? data.movies : data.series;
  const list = Array.isArray(rawList) ? rawList : [];

  const items: MediaItem[] = list.map((entry, idx) => {
    const id = entry.id || `${opts.kind}-${entry.tmdbId || idx}`;
    const candidateSources: StreamSource[] = [];
    if (entry.directPlaybackUrl) {
      candidateSources.push({
        id: `${id}-direct`,
        label: 'Servidor Directo',
        lang: entry.languages?.[0] || 'ES',
        quality: entry.quality || '1080p',
        sourceUrl: entry.directPlaybackUrl,
        resolvedStreamUrl: entry.directPlaybackUrl,
        protocol: detectVodUrlProtocol(entry.directPlaybackUrl),
        health: 'up',
      });
    }

    return {
      id,
      kind: opts.kind,
      title: entry.title,
      subtitle: entry.originalTitle || entry.platform,
      overview: entry.overview,
      poster: entry.poster,
      backdrop: entry.backdrop,
      year: entry.year,
      rating: entry.rating,
      quality: entry.quality || (opts.kind === 'movie' ? 'HD' : 'Series'),
      languages: Array.isArray(entry.languages) && entry.languages.length > 0 ? entry.languages : ['ES'],
      tmdbId: entry.tmdbId,
      sources: candidateSources,
    };
  });

  return {
    items,
    hasMore: Boolean(data.hasMore),
  };
}

function detectVodUrlProtocol(url: string): StreamProtocol {
  return /\.(?:mp4|webm|m4v|mkv)(?:\?|$)/i.test(url) ? 'direct_mp4' : 'hls_vod';
}

export async function fetchSeriesDetails(opts: {
  tmdbId: string | number;
  season: number;
  signal?: AbortSignal;
}): Promise<MediaDetailsPayload> {
  const cleanId = String(opts.tmdbId).replace(/\D/g, '');
  const data = await fetchJsonWithTimeout<{
    success?: boolean;
    details?: {
      tmdbId: number | string;
      title: string;
      overview?: string;
      year?: string;
      rating?: string;
      backdrop?: string;
      genres?: readonly string[];
      seasons?: ReadonlyArray<{ seasonNumber: number; name: string; episodeCount: number }>;
      episodes?: ReadonlyArray<{
        episodeNumber: number;
        title?: string;
        name?: string;
        overview?: string;
        runtime?: number;
        still?: string;
      }>;
    };
  }>(`/api/catalog/tv/${cleanId}?season=${Math.max(1, opts.season)}`, {
    timeoutMs: 12_000,
    signal: opts.signal,
  });

  if (!data.details) {
    throw new Error('No se pudieron cargar los detalles de la serie.');
  }

  const seasons: SeasonSummary[] = (data.details.seasons ?? []).map((s) => ({
    seasonNumber: s.seasonNumber,
    name: s.name || `Temporada ${s.seasonNumber}`,
    episodeCount: s.episodeCount ?? 0,
  }));

  const episodes: EpisodeItem[] = (data.details.episodes ?? []).map((ep) => ({
    episodeNumber: ep.episodeNumber,
    name: ep.title || ep.name || `Episodio ${ep.episodeNumber}`,
    overview: ep.overview,
    runtimeMin: ep.runtime,
    stillUrl: ep.still,
  }));

  return {
    tmdbId: data.details.tmdbId,
    title: data.details.title,
    overview: data.details.overview,
    year: data.details.year,
    rating: data.details.rating,
    backdrop: data.details.backdrop,
    genres: data.details.genres ?? [],
    seasons,
    episodes,
  };
}

export async function resolveLiveStreamViaServer(opts: {
  channelId: string;
  title: string;
  sources: readonly StreamSource[];
  signal?: AbortSignal;
}): Promise<{
  ok: boolean;
  primaryUrl: string;
  backupUrl?: string;
  mode: 'hls' | 'direct' | 'embed';
  sources: readonly StreamSource[];
}> {
  const payload = await fetchJsonWithTimeout<{
    ok?: boolean;
    streamUrl?: string;
    backupStreamUrl?: string;
    mode?: string;
    orderedTracks?: readonly RawTrackRecord[];
  }>('/api/stream/resolve', {
    method: 'POST',
    timeoutMs: 10_000,
    signal: opts.signal,
    body: {
      channelId: opts.channelId,
      title: opts.title,
      preferLang: 'ES',
      platform: 'web',
      tracks: opts.sources.map((s) => ({
        id: s.id,
        label: s.label,
        lang: s.lang,
        quality: s.quality,
        sourceUrl: s.sourceUrl,
        resolvedStreamUrl: s.resolvedStreamUrl,
        referer: s.referer,
        resolverType: s.protocol === 'direct_mp4' ? 'direct_mp4' : 'tdt_hls',
      })),
    },
  });

  const ordered = mapRawTracks(payload.orderedTracks, opts.channelId);
  const mode: 'hls' | 'direct' | 'embed' =
    payload.mode === 'embed' ? 'embed' : payload.mode === 'direct' ? 'direct' : 'hls';

  return {
    ok: Boolean(payload.ok && payload.streamUrl),
    primaryUrl: payload.streamUrl || '',
    backupUrl: payload.backupStreamUrl || undefined,
    mode,
    sources: ordered.length > 0 ? ordered : opts.sources,
  };
}

export async function resolveVodStreamViaServer(opts: {
  item: MediaItem;
  season?: number;
  episode?: number;
  preferLang?: string;
  signal?: AbortSignal;
}): Promise<{
  ok: boolean;
  primaryUrl: string;
  mode: 'hls' | 'direct' | 'embed';
  sources: readonly StreamSource[];
  error?: string;
}> {
  const params = new URLSearchParams();
  if (opts.item.tmdbId) {
    params.set('tmdbId', String(opts.item.tmdbId));
  }
  params.set('mediaType', opts.item.kind === 'tv' ? 'tv' : 'movie');
  params.set('title', opts.item.title);
  if (opts.item.year) {
    params.set('year', opts.item.year);
  }
  if (opts.season) {
    params.set('season', String(opts.season));
  }
  if (opts.episode) {
    params.set('episode', String(opts.episode));
  }
  params.set('preferLang', opts.preferLang || 'ES');
  const firstDirect = opts.item.sources[0]?.resolvedStreamUrl || opts.item.sources[0]?.sourceUrl;
  if (firstDirect) {
    params.set('directUrl', firstDirect);
  }

  try {
    const res = await fetch(`/api/extract/stream?${params.toString()}`, {
      signal: (() => {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 14_000);
        if (opts.signal) {
          if (opts.signal.aborted) {
            ctrl.abort(opts.signal.reason);
          } else {
            opts.signal.addEventListener(
              'abort',
              () => {
                clearTimeout(timer);
                ctrl.abort(opts.signal?.reason);
              },
              { once: true }
            );
          }
        }
        return ctrl.signal;
      })(),
    });

    const data = (await res.json()) as {
      success?: boolean;
      mode?: string;
      streamUrl?: string;
      tracks?: readonly RawTrackRecord[];
      error?: string;
    };

    const mappedTracks = mapRawTracks(data.tracks, opts.item.id);
    const primaryUrl = String(data.streamUrl || mappedTracks[0]?.resolvedStreamUrl || mappedTracks[0]?.sourceUrl || '').trim();
    const mode: 'hls' | 'direct' | 'embed' =
      data.mode === 'embed' ? 'embed' : data.mode === 'direct' ? 'direct' : 'hls';

    if (!res.ok || !data.success || !primaryUrl) {
      return {
        ok: false,
        primaryUrl: '',
        mode,
        sources: mappedTracks,
        error: data.error || 'No se encontró una señal estable para este título.',
      };
    }

    return {
      ok: true,
      primaryUrl,
      mode,
      sources: mappedTracks,
    };
  } catch (err: unknown) {
    if (opts.signal?.aborted) {
      throw err;
    }
    return {
      ok: false,
      primaryUrl: '',
      mode: 'hls',
      sources: [],
      error:
        err instanceof Error && /timeout|abort/i.test(err.message)
          ? 'Tiempo de espera agotado buscando fuentes.'
          : 'Error de conexión al resolver la reproducción.',
    };
  }
}
