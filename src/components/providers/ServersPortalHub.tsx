import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useVisibilityInterval } from '../../utils/visibilityInterval';
import { ChevronRight, Globe, Layers, RefreshCw, Server } from 'lucide-react';
import { DEFAULT_PROVIDER_SUMMARIES } from '../../config/publicProviderSummaries';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import {
  fetchWarmProviderSummaries,
  type WarmProviderServerSummary,
} from '../../services/xtreamProvidersService';
import {
  refreshProvidersCatalogSummaryNow,
  useXtreamProvidersCatalog,
} from '../../hooks/useXtreamProvidersCatalog';

export interface PortalOriginRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface ServersPortalHubProps {
  lang: AppLanguage;
  onSelectServer: (providerId: string, originRect?: PortalOriginRect) => void;
  onPreloadServer?: () => void;
}

const POLL_INTERVAL_MS = 4000;

export const ServersPortalHub: React.FC<ServersPortalHubProps> = ({
  lang,
  onSelectServer,
  onPreloadServer,
}) => {
  const {
    orderedSlots,
    slots,
    totals: catalogTotals,
    isSyncingAny,
    applyWarmServerSummaries,
    refreshAllProviders,
  } = useXtreamProvidersCatalog(true);

  const [summaries, setSummaries] = useState<Record<string, WarmProviderServerSummary>>({});
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const providerList = useMemo(() => {
    if (orderedSlots.length > 0) {
      return orderedSlots.map((slot) => ({
        id: slot.providerId,
        name: slot.providerName,
        accentColor: slot.accentColor || '#7C3AED',
        kind: slot.kind,
      }));
    }
    return DEFAULT_PROVIDER_SUMMARIES;
  }, [orderedSlots]);

  const loadWarmSummary = useCallback(
    async (signal?: AbortSignal, showSpinner = false) => {
      if (showSpinner) setRefreshing(true);
      try {
        const [list] = await Promise.all([
          fetchWarmProviderSummaries(signal),
          refreshProvidersCatalogSummaryNow(signal),
        ]);
        if (signal?.aborted) return;
        if (list.length > 0) {
          applyWarmServerSummaries(list);
          setSummaries((prev) => {
            const next = { ...prev };
            for (const item of list) {
              next[item.providerId] = item;
            }
            return next;
          });
        }
      } finally {
        if (showSpinner && !signal?.aborted) setRefreshing(false);
      }
    },
    [applyWarmServerSummaries]
  );

  useEffect(() => {
    const ctrl = new AbortController();
    void loadWarmSummary(ctrl.signal, false);
    return () => ctrl.abort();
  }, [loadWarmSummary]);

  const effectiveCountsById = useMemo(() => {
    const map: Record<string, { live: number; movies: number; series: number }> = {};
    for (const p of providerList) {
      const slotData = slots[p.id]?.data;
      const warm = summaries[p.id];
      if (slotData?.status === 'ready') {
        map[p.id] = slotData.counts;
      } else if (warm) {
        map[p.id] = warm.counts;
      }
    }
    return map;
  }, [providerList, slots, summaries]);

  const readyCount = useMemo(
    () =>
      providerList.reduce(
        (acc, p) => (effectiveCountsById[p.id] ? acc + 1 : acc),
        0
      ),
    [providerList, effectiveCountsById]
  );

  const warmPollAttemptsRef = useRef(0);
  useEffect(() => {
    warmPollAttemptsRef.current = 0;
  }, [readyCount, providerList.length]);

  useVisibilityInterval(
    () => {
      if (readyCount >= providerList.length || warmPollAttemptsRef.current >= 5) return;
      warmPollAttemptsRef.current += 1;
      void loadWarmSummary(undefined, false);
    },
    readyCount < providerList.length ? POLL_INTERVAL_MS : null
  );

  const totals = useMemo(() => {
    let live = 0;
    let movies = 0;
    let series = 0;
    for (const c of Object.values(effectiveCountsById)) {
      live += c.live;
      movies += c.movies;
      series += c.series;
    }
    if (live + movies + series === 0 && catalogTotals.readyCount > 0) {
      return {
        live: catalogTotals.totalLive,
        movies: catalogTotals.totalMovies,
        series: catalogTotals.totalSeries,
      };
    }
    return { live, movies, series };
  }, [effectiveCountsById, catalogTotals]);

  const handleOpen = (providerId: string, e: React.MouseEvent<HTMLButtonElement>) => {
    triggerHaptic('medium');
    const r = e.currentTarget.getBoundingClientRect();
    onSelectServer(providerId, {
      left: r.left,
      top: r.top,
      width: r.width,
      height: r.height,
    });
  };

  const hasAnyWarm = readyCount > 0;
  const isBusy = refreshing || isSyncingAny;

  return (
    <section
      data-testid="servers-portal-hub"
      aria-label={pickLang(lang, {
        es: 'Servidores Precargados',
        ca: 'Servidors Precarregats',
        en: 'Preloaded Servers',
        zh: '预加载服务器',
      })}
      className="space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <h2 className="font-display font-bold text-base sm:text-lg text-white tracking-tight">
            {pickLang(lang, {
              es: 'Servidores Precargados',
              ca: 'Servidors Precarregats',
              en: 'Preloaded Servers',
              zh: '预加载服务器',
            })}
          </h2>
          <p className="text-xs text-zinc-400 tabular-nums">
            <span>
              {readyCount}/{providerList.length}{' '}
              {pickLang(lang, { es: 'listos', ca: 'llestos', en: 'ready', zh: '已就绪' })}
            </span>
            {hasAnyWarm && (
              <>
                <span className="mx-1.5 text-zinc-600" aria-hidden="true">·</span>
                <span>{totals.live.toLocaleString('es-ES')} TV</span>
                <span className="mx-1.5 text-zinc-600" aria-hidden="true">·</span>
                <span>{totals.movies.toLocaleString('es-ES')} Cine</span>
                <span className="mx-1.5 text-zinc-600" aria-hidden="true">·</span>
                <span>{totals.series.toLocaleString('es-ES')} Series</span>
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            refreshAllProviders();
            void loadWarmSummary(undefined, true);
          }}
          disabled={isBusy}
          className="min-h-9 px-3 rounded-xl bg-[#0D0D12] hover:bg-[#14141C] border border-white/[0.08] text-xs font-semibold text-zinc-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 text-[#A78BFA] ${isBusy ? 'animate-spin' : ''}`}
          />
          <span>{pickLang(lang, { es: 'Actualizar', ca: 'Actualitzar', en: 'Refresh', zh: '刷新' })}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
        {providerList.map((server) => {
          const counts = effectiveCountsById[server.id];
          const isLoadingSlot = slots[server.id]?.loading && !counts;
          const subtitle = counts
            ? `${counts.live.toLocaleString('es-ES')} TV · ${counts.movies.toLocaleString('es-ES')} Cine`
            : isLoadingSlot
            ? pickLang(lang, { es: 'Sincronizando...', ca: 'Sincronitzant...', en: 'Syncing...' })
            : pickLang(lang, { es: 'Abrir catálogo', ca: 'Obrir catàleg', en: 'Open catalog' });

          return (
            <button
              key={server.id}
              type="button"
              data-tv-focusable="true"
              onPointerEnter={() => onPreloadServer?.()}
              onTouchStart={() => onPreloadServer?.()}
              onClick={(e) => handleOpen(server.id, e)}
              className="group flex items-center gap-2.5 min-h-[60px] p-2.5 sm:px-3 rounded-xl bg-[#0D0D12] hover:bg-[#14141C] border border-white/[0.08] hover:border-white/25 text-left cursor-pointer active:scale-[0.98] transition-colors tv-focus-ring"
            >
              <span
                className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: `${server.accentColor}1F`,
                  color: server.accentColor,
                }}
              >
                <Server className="w-4 h-4" />
              </span>

              <div className="min-w-0 flex-1">
                <p className="font-display font-bold text-xs sm:text-[13px] text-white truncate">
                  {server.name}
                </p>
                <p className="text-[11px] text-zinc-400 truncate tabular-nums mt-0.5">
                  {subtitle}
                </p>
              </div>

              <ChevronRight className="w-4 h-4 text-zinc-600 group-hover:text-zinc-300 shrink-0 transition-colors" />
            </button>
          );
        })}

        <button
          type="button"
          data-tv-focusable="true"
          onPointerEnter={() => onPreloadServer?.()}
          onTouchStart={() => onPreloadServer?.()}
          onClick={(e) => handleOpen('all', e)}
          className="group flex items-center gap-2.5 min-h-[60px] p-2.5 sm:px-3 rounded-xl bg-[#0D0D12] hover:bg-[#14141C] border border-[#9146FF]/40 hover:border-[#9146FF] text-left cursor-pointer active:scale-[0.98] transition-colors tv-focus-ring"
        >
          <span className="w-9 h-9 rounded-lg bg-[#9146FF]/20 text-[#C4B5FD] flex items-center justify-center shrink-0">
            <Layers className="w-4 h-4" />
          </span>

          <div className="min-w-0 flex-1">
            <p className="font-display font-bold text-xs sm:text-[13px] text-white truncate">
              {pickLang(lang, { es: 'Catálogo Total', ca: 'Catàleg Total', en: 'All Servers' })}
            </p>
            <p className="text-[11px] text-zinc-400 truncate tabular-nums mt-0.5">
              {hasAnyWarm
                ? `${totals.live.toLocaleString('es-ES')} TV · ${totals.movies.toLocaleString('es-ES')} Cine`
                : `${providerList.length} servidores`}
            </p>
          </div>

          <ChevronRight className="w-4 h-4 text-zinc-500 group-hover:text-white shrink-0 transition-colors" />
        </button>

        <button
          type="button"
          data-testid="card-china-sport"
          data-tv-focusable="true"
          onPointerEnter={() => onPreloadServer?.()}
          onTouchStart={() => onPreloadServer?.()}
          onClick={(e) => handleOpen('china_sport', e)}
          className="group flex items-center gap-2.5 min-h-[60px] p-2.5 sm:px-3 rounded-xl bg-[#0D0D12] hover:bg-[#14141C] border border-white/[0.08] hover:border-red-400/60 text-left cursor-pointer active:scale-[0.98] transition-colors tv-focus-ring"
        >
          <span className="w-9 h-9 rounded-lg bg-red-500/15 text-red-400 flex items-center justify-center shrink-0">
            <Globe className="w-4 h-4" />
          </span>

          <div className="min-w-0 flex-1">
            <p className="font-display font-bold text-xs sm:text-[13px] text-white truncate">
              CHINA SPORT
            </p>
            <p className="text-[11px] text-zinc-400 truncate mt-0.5">
              Hong Kong · Taiwán · China
            </p>
          </div>

          <ChevronRight className="w-4 h-4 text-zinc-600 group-hover:text-white shrink-0 transition-colors" />
        </button>
      </div>
    </section>
  );
};
