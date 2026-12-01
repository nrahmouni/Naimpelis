import { useSyncExternalStore } from 'react';
import { Film, Play, Tv } from 'lucide-react';
import type { MediaItem } from '../core';
import { hotMemoryStore } from '../hot-path';

interface CatalogVodViewProps {
  readonly kind: 'movie' | 'tv';
  readonly items: readonly MediaItem[];
  readonly loading: boolean;
  readonly loadingMore: boolean;
  readonly hasMore: boolean;
  readonly error: string | null;
  readonly onSelectItem: (item: MediaItem) => void;
  readonly onLoadMore: () => void;
  readonly onRetry: () => void;
}

export function CatalogVodView({
  kind,
  items,
  loading,
  loadingMore,
  hasMore,
  error,
  onSelectItem,
  onLoadMore,
  onRetry,
}: CatalogVodViewProps) {
  const hotSnapshot = useSyncExternalStore(
    hotMemoryStore.subscribe,
    hotMemoryStore.getSnapshot
  );

  const label = kind === 'movie' ? 'Películas' : 'Series';

  if (loading && items.length === 0) {
    return (
      <section className="mx-auto max-w-7xl px-4 py-6 sm:px-6" aria-label={label}>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {Array.from({ length: 18 }).map((_, idx) => (
            <div key={idx} className="space-y-2">
              <div className="aspect-[2/3] w-full rounded-lg border border-white/10 bg-[#0a0a0a] animate-pulse" />
              <div className="h-3.5 w-3/4 rounded bg-white/10 animate-pulse" />
              <div className="h-3 w-1/2 rounded bg-white/5 animate-pulse" />
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (error && items.length === 0) {
    return (
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6" aria-label={label}>
        <div className="rounded-lg border border-white/10 bg-[#0a0a0a] p-6 text-center">
          <p className="text-sm text-zinc-300">{error}</p>
          <button
            type="button"
            data-focusable="true"
            onClick={onRetry}
            className="mt-3 rounded-md bg-white px-4 py-1.5 text-xs font-semibold text-black"
          >
            Reintentar
          </button>
        </div>
      </section>
    );
  }

  if (items.length === 0) {
    return (
      <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6" aria-label={label}>
        <div className="rounded-lg border border-white/10 bg-[#0a0a0a] p-8 text-center text-sm text-zinc-400">
          No se encontraron {label.toLowerCase()} para tu búsqueda.
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-5 sm:px-6" aria-label={label}>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {items.map((item) => {
          const progress = hotSnapshot.progressById[item.id];
          const progressPct =
            progress && progress.durationSec > 0
              ? Math.min(100, Math.round((progress.positionSec / progress.durationSec) * 100))
              : 0;
          const primaryLang = item.languages[0] || 'ES';

          return (
            <button
              key={item.id}
              type="button"
              data-focusable="true"
              onClick={() => onSelectItem(item)}
              className="group flex flex-col text-left focus:outline-none"
            >
              <div className="oled-card relative aspect-[2/3] w-full overflow-hidden rounded-lg">
                {item.poster ? (
                  <img
                    src={item.poster}
                    alt={item.title}
                    loading="lazy"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    onError={(e) => {
                      e.currentTarget.style.display = 'none';
                    }}
                  />
                ) : null}

                <div className="pointer-events-none absolute inset-0 -z-10 flex flex-col items-center justify-center gap-2 bg-[#0a0a0a] p-4 text-center">
                  {kind === 'movie' ? (
                    <Film className="h-7 w-7 text-zinc-600" aria-hidden="true" />
                  ) : (
                    <Tv className="h-7 w-7 text-zinc-600" aria-hidden="true" />
                  )}
                  <span className="line-clamp-3 text-xs font-medium text-zinc-500">
                    {item.title}
                  </span>
                </div>

                <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-black">
                    <Play className="ml-0.5 h-5 w-5 fill-current" aria-hidden="true" />
                  </span>
                </div>

                {progressPct > 2 && (
                  <div className="absolute inset-x-0 bottom-0 h-1 bg-white/20">
                    <div
                      className="h-full bg-white"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                )}
              </div>

              <div className="mt-2 min-w-0 px-0.5">
                <h3 className="truncate text-sm font-semibold text-white group-hover:text-zinc-200">
                  {item.title}
                </h3>
                <p className="mt-0.5 truncate font-mono-num text-xs text-zinc-400">
                  {[item.year, item.quality, primaryLang].filter(Boolean).join(' · ')}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {hasMore && (
        <div className="mt-8 flex justify-center">
          <button
            type="button"
            data-focusable="true"
            disabled={loadingMore}
            onClick={onLoadMore}
            className="rounded-md border border-white/15 bg-[#0a0a0a] px-6 py-2.5 text-xs font-semibold text-white transition-colors hover:border-white/40 hover:bg-[#121212] disabled:opacity-50"
          >
            {loadingMore ? 'Cargando...' : `Cargar más ${label.toLowerCase()}`}
          </button>
        </div>
      )}
    </section>
  );
}
