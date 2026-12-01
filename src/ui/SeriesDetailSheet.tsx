import { useEffect, useState } from 'react';
import { Play, X } from 'lucide-react';
import type { EpisodeItem, MediaDetailsPayload, MediaItem } from '../core';
import { fetchSeriesDetails } from '../cold-path';

interface SeriesDetailSheetProps {
  readonly item: MediaItem;
  readonly onClose: () => void;
  readonly onPlayEpisode: (item: MediaItem, season: number, episode: EpisodeItem) => void;
}

export function SeriesDetailSheet({
  item,
  onClose,
  onPlayEpisode,
}: SeriesDetailSheetProps) {
  const [selectedSeason, setSelectedSeason] = useState(1);
  const [details, setDetails] = useState<MediaDetailsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item.tmdbId) {
      setLoading(false);
      setError('Esta serie no dispone de índice de episodios.');
      return;
    }

    const ctrl = new AbortController();
    setLoading(true);
    setError(null);

    fetchSeriesDetails({
      tmdbId: item.tmdbId,
      season: selectedSeason,
      signal: ctrl.signal,
    })
      .then((payload) => {
        if (!ctrl.signal.aborted) {
          setDetails(payload);
          setLoading(false);
        }
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        setLoading(false);
        setError(err instanceof Error ? err.message : 'Error al cargar capítulos');
      });

    return () => ctrl.abort();
  }, [item.tmdbId, selectedSeason]);

  const backdropUrl = details?.backdrop || item.backdrop || item.poster;

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-black/85 p-0 backdrop-blur-sm sm:items-center sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
      onClick={onClose}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-xl border border-white/15 bg-[#0a0a0a] sm:rounded-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative flex items-end justify-between gap-4 border-b border-white/10 bg-black p-5 sm:p-6">
          {backdropUrl ? (
            <img
              src={backdropUrl}
              alt=""
              referrerPolicy="no-referrer"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-25"
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          ) : null}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0a0a0a] via-[#0a0a0a]/65 to-transparent" />

          <div className="relative z-10 min-w-0">
            <h2 className="text-xl font-bold text-white sm:text-2xl">
              {details?.title || item.title}
            </h2>
            <p className="mt-1 font-mono-num text-xs text-zinc-300">
              {[
                details?.year || item.year,
                details?.rating || item.rating ? `★ ${details?.rating || item.rating}` : '',
                ...(details?.genres.slice(0, 3) ?? []),
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {(details?.overview || item.overview) && (
              <p className="mt-2 line-clamp-3 max-w-2xl text-xs leading-relaxed text-zinc-300 sm:text-sm">
                {details?.overview || item.overview}
              </p>
            )}
          </div>

          <button
            type="button"
            data-focusable="true"
            aria-label="Cerrar ficha"
            onClick={onClose}
            className="relative z-10 shrink-0 rounded-md border border-white/15 bg-black/80 p-2 text-zinc-300 hover:border-white/40 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto border-b border-white/10 px-5 py-3 no-scrollbar">
          {(details?.seasons.length
            ? details.seasons
            : [{ seasonNumber: 1, name: 'Temporada 1', episodeCount: 0 }]
          ).map((s) => (
            <button
              key={s.seasonNumber}
              type="button"
              data-focusable="true"
              onClick={() => setSelectedSeason(s.seasonNumber)}
              className={`shrink-0 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                selectedSeason === s.seasonNumber
                  ? 'bg-white text-black'
                  : 'border border-white/10 bg-black text-zinc-300 hover:border-white/30 hover:text-white'
              }`}
            >
              {s.name}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5">
          {loading ? (
            <div className="space-y-2.5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-16 rounded-lg border border-white/10 bg-black animate-pulse"
                />
              ))}
            </div>
          ) : error ? (
            <div className="rounded-lg border border-white/10 bg-black p-6 text-center text-sm text-zinc-400">
              {error}
            </div>
          ) : details && details.episodes.length > 0 ? (
            <div className="space-y-2">
              {details.episodes.map((ep) => (
                <button
                  key={ep.episodeNumber}
                  type="button"
                  data-focusable="true"
                  onClick={() => onPlayEpisode(item, selectedSeason, ep)}
                  className="oled-card group flex w-full items-center justify-between gap-4 rounded-lg p-3 text-left"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-white/10 bg-black font-mono-num text-xs font-bold text-zinc-300">
                      {String(ep.episodeNumber).padStart(2, '0')}
                    </span>
                    <div className="min-w-0">
                      <h4 className="truncate text-sm font-semibold text-white">
                        {ep.name}
                      </h4>
                      {ep.overview ? (
                        <p className="mt-0.5 line-clamp-1 text-xs text-zinc-400">
                          {ep.overview}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-3">
                    {ep.runtimeMin ? (
                      <span className="font-mono-num text-xs text-zinc-500">
                        {ep.runtimeMin} min
                      </span>
                    ) : null}
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-black transition-transform group-hover:scale-105">
                      <Play className="ml-0.5 h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          ) : (
            <div className="rounded-lg border border-white/10 bg-black p-6 text-center text-sm text-zinc-400">
              No hay episodios disponibles en esta temporada.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
