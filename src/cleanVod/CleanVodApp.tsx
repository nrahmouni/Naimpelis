import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Film,
  Link2,
  Play,
  Search,
  Terminal,
  Tv,
} from 'lucide-react';
import { CleanVodPlayer } from './CleanVodPlayer';
import { LiquidGlassDefs } from '../components/visual/LiquidGlassDefs';
import { LongPressActionMenu } from '../components/ui/LongPressActionMenu';
import { initMaterialGlassPhysics } from '../utils/materialGlassPhysics';
import { initMotionFlowEngine } from '../utils/motionFlowEngine';
import type {
  CleanVodLogEntry,
  CleanVodSearchItem,
  CleanVodSeriesDetails,
  CleanVodSessionResponse,
  CleanVodSubtitle,
  CleanVodTrack,
} from './types';

const PUBLIC_HLS_TEST_STREAM =
  'https://test-streams.mux.dev/x36xhzz/x36xhzz.m3u8';

function nowTimeLabel(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

export function CleanVodApp() {
  const logSeqRef = useRef(0);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<CleanVodSearchItem[]>([]);

  const [selectedSeries, setSelectedSeries] = useState<CleanVodSearchItem | null>(null);
  const [seriesDetails, setSeriesDetails] = useState<CleanVodSeriesDetails | null>(null);
  const [loadingSeries, setLoadingSeries] = useState(false);
  const [activeSeason, setActiveSeason] = useState(1);

  const [directUrl, setDirectUrl] = useState('');
  const [directReferer, setDirectReferer] = useState('');
  const [preferLang, setPreferLang] = useState<'ES' | 'LAT' | 'VOSE' | 'EN'>('ES');

  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState<string | null>(null);
  const [activeTitle, setActiveTitle] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [tracks, setTracks] = useState<CleanVodTrack[]>([]);
  const [subtitles, setSubtitles] = useState<CleanVodSubtitle[]>([]);
  const [activeTrackIndex, setActiveTrackIndex] = useState(0);
  const [loadingAlternatives, setLoadingAlternatives] = useState(false);

  const lastSessionPayloadRef = useRef<Record<string, unknown> | null>(null);
  const excludedHostsRef = useRef<Set<string>>(new Set());

  const [logs, setLogs] = useState<CleanVodLogEntry[]>([]);
  const [showLogs, setShowLogs] = useState(true);

  const appendLog = useCallback((level: CleanVodLogEntry['level'], message: string) => {
    logSeqRef.current += 1;
    const entry: CleanVodLogEntry = {
      id: logSeqRef.current,
      time: nowTimeLabel(),
      level,
      message,
    };
    setLogs((prev) => [entry, ...prev].slice(0, 40));
  }, []);

  const startSession = useCallback(
    async (payload: Record<string, unknown>, label: string) => {
      lastSessionPayloadRef.current = payload.directUrl ? null : payload;
      excludedHostsRef.current = new Set();
      setSessionId(null);
      setResolving(true);
      setResolveError(null);
      setTracks([]);
      setSubtitles([]);
      setActiveTrackIndex(0);
      setActiveTitle(label);
      appendLog('info', `Solicitando sesión limpia: ${label}`);

      try {
        const res = await fetch('/api/clean-vod/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const data = (await res.json().catch(() => ({}))) as CleanVodSessionResponse;
        if (!res.ok || !data.success || !data.tracks?.length) {
          const msg = data.error || `Error HTTP ${res.status} resolviendo la fuente.`;
          setResolveError(msg);
          appendLog('error', msg);
          return;
        }
        setSessionId(data.sessionId || null);
        setActiveTitle(data.title || label);
        setTracks(data.tracks);
        setSubtitles(data.subtitles || []);
        setActiveTrackIndex(0);
        appendLog(
          'info',
          `Sesión creada (${data.tracks.length} servidor${data.tracks.length > 1 ? 'es' : ''}).`
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error de red al crear la sesión.';
        setResolveError(msg);
        appendLog('error', msg);
      } finally {
        setResolving(false);
      }
    },
    [appendLog]
  );

  const requestAlternatives = useCallback(
    async (excludeHost: string, reason: string) => {
      const basePayload = lastSessionPayloadRef.current;
      if (!basePayload || loadingAlternatives) return;
      const normalizedHost = excludeHost.trim().toLowerCase();
      if (normalizedHost) excludedHostsRef.current.add(normalizedHost);
      setLoadingAlternatives(true);
      appendLog('info', `Buscando alternativa distinta a ${excludeHost} (${reason})…`);
      try {
        const res = await fetch('/api/clean-vod/session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...basePayload,
            force: true,
            excludeSessionId: sessionId || undefined,
            excludeHosts: Array.from(excludedHostsRef.current),
          }),
        });
        const data = (await res.json().catch(() => ({}))) as CleanVodSessionResponse;
        if (!res.ok || !data.success || !data.tracks?.length) {
          appendLog(
            'warn',
            data.error || `No hay otro servidor distinto disponible fuera de ${excludeHost}.`
          );
          return;
        }
        setSessionId(data.sessionId || null);
        setTracks(data.tracks);
        if (data.subtitles?.length) setSubtitles(data.subtitles);
        setActiveTrackIndex(0);
        appendLog(
          'info',
          `Alternativa encontrada: ${data.tracks[0].label} (${data.tracks[0].lang} · ${data.tracks[0].host}).`
        );
      } catch (err) {
        appendLog(
          'warn',
          err instanceof Error ? err.message : 'Error buscando servidores alternativos.'
        );
      } finally {
        setLoadingAlternatives(false);
      }
    },
    [appendLog, loadingAlternatives, sessionId]
  );

  const handleSearch = useCallback(
    async (e?: React.FormEvent) => {
      e?.preventDefault();
      const trimmed = query.trim();
      if (trimmed.length < 2) {
        setSearchError('Escribe al menos 2 caracteres.');
        return;
      }
      setSearching(true);
      setSearchError(null);
      setSelectedSeries(null);
      setSeriesDetails(null);
      try {
        const res = await fetch(`/api/clean-vod/search?q=${encodeURIComponent(trimmed)}`);
        const data = (await res.json().catch(() => ({}))) as {
          success?: boolean;
          items?: CleanVodSearchItem[];
          error?: string;
        };
        if (!res.ok || !data.success) {
          setSearchError(data.error || 'No se pudo completar la búsqueda.');
          setResults([]);
          return;
        }
        setResults(data.items || []);
        if (!data.items?.length) {
          setSearchError('Sin resultados para esa búsqueda.');
        }
      } catch {
        setSearchError('Error de conexión con el buscador.');
      } finally {
        setSearching(false);
      }
    },
    [query]
  );

  const openSeries = useCallback(async (item: CleanVodSearchItem, season = 1) => {
    setSelectedSeries(item);
    setActiveSeason(season);
    setLoadingSeries(true);
    try {
      const res = await fetch(
        `/api/clean-vod/tv/${encodeURIComponent(item.tmdbId)}?season=${season}`
      );
      const data = (await res.json().catch(() => ({}))) as {
        success?: boolean;
        details?: CleanVodSeriesDetails;
      };
      if (res.ok && data.success && data.details) {
        setSeriesDetails(data.details);
      }
    } finally {
      setLoadingSeries(false);
    }
  }, []);

  const playMovie = useCallback(
    (item: CleanVodSearchItem) => {
      void startSession(
        {
          mediaType: 'movie',
          tmdbId: item.tmdbId,
          title: item.title,
          origTitle: item.origTitle || undefined,
          year: item.year || undefined,
          preferLang,
        },
        item.title
      );
    },
    [preferLang, startSession]
  );

  const playEpisode = useCallback(
    (tmdbId: string, seriesTitle: string, season: number, episode: number, epName?: string) => {
      const label = `${seriesTitle} · ${season}x${String(episode).padStart(2, '0')}${epName ? ` — ${epName}` : ''}`;
      void startSession(
        {
          mediaType: 'tv',
          tmdbId,
          title: seriesTitle,
          season,
          episode,
          preferLang,
        },
        label
      );
    },
    [preferLang, startSession]
  );

  const playDirectUrl = useCallback(
    (e: React.FormEvent) => {
      e.preventDefault();
      const trimmed = directUrl.trim();
      if (!trimmed) return;
      void startSession(
        {
          directUrl: trimmed,
          referer: directReferer.trim() || undefined,
          title: 'Enlace directo',
        },
        'Enlace directo'
      );
    },
    [directReferer, directUrl, startSession]
  );

  useEffect(() => {
    document.title = 'Cine Puro — Motor VOD Independiente';
    const cleanupGlass = initMaterialGlassPhysics();
    const cleanupMotion = initMotionFlowEngine();
    return () => {
      cleanupGlass();
      cleanupMotion();
    };
  }, []);

  return (
    <div data-clean-vod-root="true" className="min-h-[100dvh] text-zinc-100">
      <LiquidGlassDefs />
      <LongPressActionMenu />
      <header className="sticky top-0 z-20 border-b border-white/[0.14]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <Play className="h-4 w-4 fill-current" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight text-white">Cine Puro</h1>
              <p className="text-[11px] text-zinc-400">Motor VOD aislado desde cero</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Idioma preferido"
              value={preferLang}
              onChange={(e) => setPreferLang(e.target.value as 'ES' | 'LAT' | 'VOSE' | 'EN')}
              className="h-8 rounded-lg border border-zinc-700 bg-zinc-900 px-2 text-xs text-zinc-200"
            >
              <option value="ES">Castellano</option>
              <option value="LAT">Latino</option>
              <option value="VOSE">VOSE</option>
              <option value="EN">Original</option>
            </select>
            <a
              href="/"
              className="flex h-8 items-center gap-1.5 rounded-lg border border-zinc-700 px-3 text-xs text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Volver a RiffanTV</span>
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        <section className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => playEpisode('254630', '12 12 12', 1, 1)}
            disabled={resolving}
            className="flex items-center gap-2 rounded-lg bg-zinc-100 px-3.5 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-50"
          >
            <Tv className="h-3.5 w-3.5" />
            <span>Probar 12 12 12 · 1x01</span>
          </button>
          <button
            type="button"
            onClick={() => playEpisode('254630', '12 12 12', 1, 2)}
            disabled={resolving}
            className="flex items-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800 disabled:opacity-50"
          >
            <Tv className="h-3.5 w-3.5" />
            <span>Probar 12 12 12 · 1x02</span>
          </button>
          <button
            type="button"
            onClick={() =>
              void startSession(
                { directUrl: PUBLIC_HLS_TEST_STREAM, title: 'Señal HLS de prueba (Mux)' },
                'Señal HLS de prueba (Mux)'
              )
            }
            disabled={resolving}
            className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Señal HLS de prueba</span>
          </button>
        </section>

        {(resolving || resolveError || tracks.length > 0) && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-white">{activeTitle}</h2>
              <button
                type="button"
                onClick={() => setShowLogs((v) => !v)}
                className="flex items-center gap-1.5 rounded-lg border border-zinc-800 px-2.5 py-1 text-xs text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-200"
              >
                <Terminal className="h-3.5 w-3.5" />
                <span>{showLogs ? 'Ocultar registro' : 'Ver registro'}</span>
              </button>
            </div>

            {resolving && (
              <div className="flex aspect-video w-full items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950">
                <div className="flex items-center gap-3 text-sm text-zinc-300">
                  <span className="h-3 w-3 animate-ping rounded-full bg-emerald-400" />
                  Buscando fuente y preparando sesión limpia…
                </div>
              </div>
            )}

            {!resolving && resolveError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-4 text-sm text-rose-200"
              >
                {resolveError}
              </div>
            )}

            {!resolving && tracks.length > 0 && (
              <CleanVodPlayer
                title={activeTitle}
                tracks={tracks}
                subtitles={subtitles}
                activeTrackIndex={activeTrackIndex}
                onChangeTrack={setActiveTrackIndex}
                onRequestAlternatives={lastSessionPayloadRef.current ? requestAlternatives : undefined}
                loadingAlternatives={loadingAlternatives}
                onLog={appendLog}
              />
            )}

            {showLogs && logs.length > 0 && (
              <div className="max-h-44 overflow-y-auto rounded-xl border border-zinc-800/80 bg-zinc-950 p-3 font-mono text-[11px]">
                {logs.map((entry) => (
                  <div
                    key={entry.id}
                    className={`flex gap-2 py-0.5 ${
                      entry.level === 'error'
                        ? 'text-rose-300'
                        : entry.level === 'warn'
                          ? 'text-amber-300'
                          : 'text-zinc-400'
                    }`}
                  >
                    <span className="shrink-0 text-zinc-600">{entry.time}</span>
                    <span>{entry.message}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <section className="grid gap-4 lg:grid-cols-3">
          <form
            onSubmit={handleSearch}
            className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 lg:col-span-2"
          >
            <label
              htmlFor="clean-vod-search"
              className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-zinc-400"
            >
              <Search className="h-3.5 w-3.5" />
              Buscar película o serie
            </label>
            <div className="flex gap-2">
              <input
                id="clean-vod-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ej: 12 12 12, Oppenheimer, Breaking Bad…"
                className="h-10 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-sm text-white placeholder-zinc-500 focus:border-emerald-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={searching}
                className="h-10 rounded-lg bg-emerald-500 px-4 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                {searching ? 'Buscando…' : 'Buscar'}
              </button>
            </div>
            {searchError && <p className="text-xs text-amber-300">{searchError}</p>}
          </form>

          <form
            onSubmit={playDirectUrl}
            className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4"
          >
            <label
              htmlFor="clean-vod-direct-url"
              className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-zinc-400"
            >
              <Link2 className="h-3.5 w-3.5" />
              Reproducir enlace directo
            </label>
            <input
              id="clean-vod-direct-url"
              type="url"
              value={directUrl}
              onChange={(e) => setDirectUrl(e.target.value)}
              placeholder="https://.../master.m3u8 o .mp4"
              className="h-9 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-white placeholder-zinc-500 focus:border-emerald-400 focus:outline-none"
            />
            <div className="flex gap-2">
              <input
                type="url"
                aria-label="Referer opcional"
                value={directReferer}
                onChange={(e) => setDirectReferer(e.target.value)}
                placeholder="Referer (opcional)"
                className="h-9 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs text-white placeholder-zinc-500 focus:border-emerald-400 focus:outline-none"
              />
              <button
                type="submit"
                disabled={resolving || !directUrl.trim()}
                className="h-9 rounded-lg bg-zinc-100 px-3 text-xs font-semibold text-zinc-950 transition hover:bg-white disabled:opacity-50"
              >
                Abrir
              </button>
            </div>
          </form>
        </section>

        {selectedSeries && (
          <section className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">{selectedSeries.title}</h3>
                <p className="text-xs text-zinc-400">Selecciona temporada y episodio</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedSeries(null);
                  setSeriesDetails(null);
                }}
                className="text-xs text-zinc-400 hover:text-white"
              >
                Cerrar
              </button>
            </div>

            {seriesDetails?.seasons && seriesDetails.seasons.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {seriesDetails.seasons.map((s) => (
                  <button
                    key={s.season_number}
                    type="button"
                    onClick={() => void openSeries(selectedSeries, s.season_number)}
                    className={`rounded-lg border px-3 py-1 text-xs transition ${
                      activeSeason === s.season_number
                        ? 'border-emerald-400 bg-emerald-500/15 font-semibold text-emerald-200'
                        : 'border-zinc-700 bg-zinc-950 text-zinc-300 hover:text-white'
                    }`}
                  >
                    T{s.season_number}
                  </button>
                ))}
              </div>
            )}

            {loadingSeries ? (
              <p className="text-xs text-zinc-400">Cargando episodios…</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {(seriesDetails?.episodes || []).map((ep) => (
                  <button
                    key={ep.episode_number}
                    type="button"
                    onClick={() =>
                      playEpisode(
                        selectedSeries.tmdbId,
                        selectedSeries.title,
                        activeSeason,
                        ep.episode_number,
                        ep.name
                      )
                    }
                    className="flex items-start gap-2.5 rounded-lg border border-zinc-800 bg-zinc-950 p-3 text-left transition hover:border-emerald-400/60 hover:bg-zinc-900"
                  >
                    <span className="mt-0.5 rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200">
                      {activeSeason}x{String(ep.episode_number).padStart(2, '0')}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium text-white">
                        {ep.name || `Episodio ${ep.episode_number}`}
                      </span>
                      {ep.runtime ? (
                        <span className="text-[11px] text-zinc-500">{ep.runtime} min</span>
                      ) : null}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {results.length > 0 && !selectedSeries && (
          <section className="space-y-3">
            <h2 className="text-sm font-semibold text-zinc-300">
              Resultados ({results.length})
            </h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
              {results.map((item) => (
                <button
                  key={`${item.mediaType}-${item.tmdbId}`}
                  type="button"
                  onClick={() =>
                    item.mediaType === 'tv' ? void openSeries(item, 1) : playMovie(item)
                  }
                  className="group overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/60 text-left transition hover:border-emerald-400/60"
                >
                  <div className="aspect-[2/3] w-full overflow-hidden bg-zinc-950">
                    {item.poster ? (
                      <img
                        src={item.poster}
                        alt={item.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <div className="flex h-full items-center justify-center text-zinc-600">
                        {item.mediaType === 'tv' ? <Tv className="h-8 w-8" /> : <Film className="h-8 w-8" />}
                      </div>
                    )}
                  </div>
                  <div className="p-2.5">
                    <p className="truncate text-xs font-semibold text-white">{item.title}</p>
                    <p className="text-[11px] text-zinc-400">
                      {item.mediaType === 'tv' ? 'Serie' : 'Película'}
                      {item.year ? ` · ${item.year}` : ''}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export default CleanVodApp;
