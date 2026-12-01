import { useMemo, useState, useSyncExternalStore } from 'react';
import { Eye, EyeOff, Play, RefreshCw, Star } from 'lucide-react';
import {
  alignEpgSlot,
  type EpgChannelProgram,
  type LiveChannel,
} from '../core';
import {
  channelStabilityProber,
  hotMemoryStore,
} from '../hot-path';
import { StatusIndicator } from './StatusIndicator';

interface LiveTvViewProps {
  readonly channels: readonly LiveChannel[];
  readonly epgByChannelId: Readonly<Record<string, EpgChannelProgram>>;
  readonly searchQuery: string;
  readonly loading: boolean;
  readonly error: string | null;
  readonly activeChannelId?: string;
  readonly onSelectChannel: (channel: LiveChannel) => void;
  readonly onRefresh: () => void;
}

export function LiveTvView({
  channels,
  epgByChannelId,
  searchQuery,
  loading,
  error,
  activeChannelId,
  onSelectChannel,
  onRefresh,
}: LiveTvViewProps) {
  const [filterMode, setFilterMode] = useState<'all' | 'favorites'>('all');
  const [showOffline, setShowOffline] = useState(false);

  const telemetryMap = useSyncExternalStore(
    channelStabilityProber.subscribe,
    channelStabilityProber.getSnapshot
  );
  const hotSnapshot = useSyncExternalStore(
    hotMemoryStore.subscribe,
    hotMemoryStore.getSnapshot
  );

  const favoriteSet = useMemo(
    () => new Set(hotSnapshot.favoriteChannelIds),
    [hotSnapshot.favoriteChannelIds]
  );

  const { visibleChannels, offlineHiddenCount } = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    let hiddenCount = 0;

    const filtered = channels.filter((ch) => {
      if (filterMode === 'favorites' && !favoriteSet.has(ch.id)) {
        return false;
      }
      if (q) {
        const epgTitle = epgByChannelId[ch.id]?.now?.title?.toLowerCase() || '';
        const matches =
          ch.name.toLowerCase().includes(q) ||
          ch.network.toLowerCase().includes(q) ||
          ch.category.toLowerCase().includes(q) ||
          epgTitle.includes(q);
        if (!matches) return false;
      }
      const status = telemetryMap[ch.id]?.status ?? 'STABLE';
      if (status === 'OFFLINE' && !showOffline && !q) {
        hiddenCount += 1;
        return false;
      }
      return true;
    });

    const sorted = [...filtered].sort((a, b) => {
      const aFav = favoriteSet.has(a.id) ? 1 : 0;
      const bFav = favoriteSet.has(b.id) ? 1 : 0;
      if (aFav !== bFav) return bFav - aFav;
      return a.dial - b.dial;
    });

    return { visibleChannels: sorted, offlineHiddenCount: hiddenCount };
  }, [channels, epgByChannelId, favoriteSet, filterMode, searchQuery, showOffline, telemetryMap]);

  if (loading && channels.length === 0) {
    return (
      <section className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 rounded-lg border border-white/10 bg-[#0a0a0a] animate-pulse"
            />
          ))}
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-7xl px-4 py-5 sm:px-6" aria-label="TV en Directo">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-focusable="true"
            onClick={() => setFilterMode('all')}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              filterMode === 'all'
                ? 'bg-white text-black'
                : 'border border-white/10 bg-[#0a0a0a] text-zinc-300 hover:border-white/25 hover:text-white'
            }`}
          >
            Todos ({channels.length})
          </button>
          <button
            type="button"
            data-focusable="true"
            onClick={() => setFilterMode('favorites')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
              filterMode === 'favorites'
                ? 'bg-white text-black'
                : 'border border-white/10 bg-[#0a0a0a] text-zinc-300 hover:border-white/25 hover:text-white'
            }`}
          >
            <Star className="h-3.5 w-3.5" aria-hidden="true" />
            Favoritos ({favoriteSet.size})
          </button>
        </div>

        <div className="flex items-center gap-2">
          {(offlineHiddenCount > 0 || showOffline) && (
            <button
              type="button"
              data-focusable="true"
              onClick={() => setShowOffline((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#0a0a0a] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-white/25 hover:text-white"
            >
              {showOffline ? (
                <>
                  <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  Ocultar caídos
                </>
              ) : (
                <>
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  Mostrar caídos ({offlineHiddenCount})
                </>
              )}
            </button>
          )}
          <button
            type="button"
            data-focusable="true"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-[#0a0a0a] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:border-white/25 hover:text-white"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Actualizar
          </button>
        </div>
      </div>

      {error && visibleChannels.length === 0 ? (
        <div className="rounded-lg border border-white/10 bg-[#0a0a0a] p-6 text-center">
          <p className="text-sm text-zinc-300">{error}</p>
          <button
            type="button"
            data-focusable="true"
            onClick={onRefresh}
            className="mt-3 rounded-md bg-white px-4 py-1.5 text-xs font-semibold text-black"
          >
            Reintentar
          </button>
        </div>
      ) : visibleChannels.length === 0 ? (
        <div className="rounded-lg border border-white/10 bg-[#0a0a0a] p-8 text-center text-sm text-zinc-400">
          {filterMode === 'favorites'
            ? 'No tienes canales favoritos todavía. Pulsa la estrella en cualquier canal.'
            : 'No hay canales disponibles para esta búsqueda.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {visibleChannels.map((ch) => {
            const telemetry = telemetryMap[ch.id];
            const status = telemetry?.status ?? 'STABLE';
            const epg = epgByChannelId[ch.id];
            const nowSlot = epg?.now;
            const liveTiming = nowSlot
              ? alignEpgSlot(nowSlot.startMs, nowSlot.stopMs)
              : null;
            const isFav = favoriteSet.has(ch.id);
            const isActive = activeChannelId === ch.id;

            return (
              <div
                key={ch.id}
                role="button"
                tabIndex={0}
                data-focusable="true"
                onClick={() => onSelectChannel(ch)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectChannel(ch);
                  }
                }}
                onMouseEnter={() => channelStabilityProber.prewarmOnIntent(ch.id, ch.sources)}
                onFocus={() => channelStabilityProber.prewarmOnIntent(ch.id, ch.sources)}
                className={`oled-card group relative flex cursor-pointer flex-col justify-between rounded-lg p-3.5 text-left ${
                  isActive ? 'border-white bg-[#121212]' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="relative flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded border border-white/10 bg-black">
                      <span className="pointer-events-none select-none font-mono-num text-[11px] font-bold tracking-wider text-zinc-400">
                        {ch.shortMark}
                      </span>
                      {ch.logoUrl ? (
                        <img
                          src={ch.logoUrl}
                          alt={ch.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 h-full w-full bg-black object-contain p-1.5"
                          onError={(e) => {
                            e.currentTarget.style.display = 'none';
                          }}
                        />
                      ) : null}
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2">
                        <span className="font-mono-num text-xs text-zinc-500">
                          {String(ch.dial).padStart(2, '0')}
                        </span>
                        <h3 className="truncate text-sm font-semibold text-white">
                          {ch.name}
                        </h3>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-zinc-400">
                        {nowSlot?.title || `${ch.network} · ${ch.quality}`}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1.5">
                    <button
                      type="button"
                      aria-label={isFav ? `Quitar ${ch.name} de favoritos` : `Añadir ${ch.name} a favoritos`}
                      onClick={(e) => {
                        e.stopPropagation();
                        hotMemoryStore.toggleFavoriteChannelInstant(ch.id);
                      }}
                      className="rounded p-1.5 text-zinc-500 transition-colors hover:bg-white/10 hover:text-white"
                    >
                      <Star
                        className={`h-4 w-4 ${isFav ? 'fill-white text-white' : ''}`}
                        aria-hidden="true"
                      />
                    </button>
                    <span className="flex h-7 w-7 items-center justify-center rounded border border-white/10 bg-black text-zinc-300 group-hover:border-white/30 group-hover:text-white">
                      <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                    </span>
                  </div>
                </div>

                <div className="mt-3">
                  <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                    <StatusIndicator status={status} latencyMs={telemetry?.latencyMs} />
                    <span className="font-mono-num text-[11px] text-zinc-500">
                      {ch.quality} · {ch.sources.length} {ch.sources.length === 1 ? 'fuente' : 'fuentes'}
                    </span>
                  </div>
                  <div className="h-0.5 w-full overflow-hidden bg-white/10">
                    <div
                      className="h-full bg-white/80 transition-[width] duration-300"
                      style={{
                        width: `${liveTiming?.isCurrent ? liveTiming.progressPct : epg?.progressPct ?? 0}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
