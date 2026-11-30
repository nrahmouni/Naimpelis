import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronRight, Globe, Layers, RefreshCw, Server } from 'lucide-react';
import { DEFAULT_PROVIDER_SUMMARIES } from '../../config/defaultProviders';
import type { AppLanguage } from '../../types';
import { pickLang } from '../../utils/i18n';
import { triggerHaptic } from '../../utils/haptics';
import {
  fetchWarmProviderSummaries,
  type WarmProviderServerSummary,
} from '../../services/xtreamProvidersService';
import { MagneticTiltCard } from '../ui/MagneticTiltCard';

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
  const [summaries, setSummaries] = useState<Record<string, WarmProviderServerSummary>>({});
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const loadWarmSummary = useCallback(async (signal?: AbortSignal, showSpinner = false) => {
    if (showSpinner) setRefreshing(true);
    try {
      const list = await fetchWarmProviderSummaries(signal);
      if (signal?.aborted) return;
      if (list.length > 0) {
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
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    void loadWarmSummary(ctrl.signal, false);
    return () => ctrl.abort();
  }, [loadWarmSummary]);

  const readyCount = useMemo(
    () =>
      DEFAULT_PROVIDER_SUMMARIES.reduce(
        (acc, p) => (summaries[p.id] ? acc + 1 : acc),
        0
      ),
    [summaries]
  );

  useEffect(() => {
    if (readyCount >= DEFAULT_PROVIDER_SUMMARIES.length) return;
    let attempts = 0;
    const id = window.setInterval(() => {
      attempts += 1;
      void loadWarmSummary(undefined, false);
      if (attempts >= 5) {
        window.clearInterval(id);
      }
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(id);
  }, [readyCount, loadWarmSummary]);

  const totals = useMemo(() => {
    let live = 0;
    let movies = 0;
    let series = 0;
    for (const item of Object.values(summaries)) {
      live += item.counts.live;
      movies += item.counts.movies;
      series += item.counts.series;
    }
    return { live, movies, series };
  }, [summaries]);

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

  return (
    <section
      data-testid="servers-portal-hub"
      aria-label={pickLang(lang, {
        es: 'Servidores Privados',
        ca: 'Servidors Privats',
        en: 'Dedicated Servers',
        zh: '私享服务器',
      })}
      className="space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
        <div className="min-w-0 space-y-0.5">
          <h2 className="font-display font-bold text-sm sm:text-base text-white tracking-tight">
            {pickLang(lang, {
              es: 'Servidores Privados',
              ca: 'Servidors Privats',
              en: 'Dedicated Servers',
              zh: '私享服务器',
            })}
          </h2>
          <p className="text-xs text-zinc-400 tabular-nums">
            <span>
              {readyCount}/{DEFAULT_PROVIDER_SUMMARIES.length}{' '}
              {pickLang(lang, { es: 'activos', ca: 'actius', en: 'ready', zh: '已就绪' })}
            </span>
            {hasAnyWarm && (
              <>
                <span className="mx-1.5 text-zinc-600" aria-hidden="true">
                  ·
                </span>
                <span>{totals.live.toLocaleString('es-ES')} TV</span>
                <span className="mx-1.5 text-zinc-600" aria-hidden="true">
                  ·
                </span>
                <span>{totals.movies.toLocaleString('es-ES')} Cine</span>
                <span className="mx-1.5 text-zinc-600" aria-hidden="true">
                  ·
                </span>
                <span>{totals.series.toLocaleString('es-ES')} Series</span>
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            void loadWarmSummary(undefined, true);
          }}
          disabled={refreshing}
          className="min-h-9 px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-semibold text-zinc-300 hover:text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 text-zinc-300 ${refreshing ? 'animate-spin' : ''}`}
          />
          <span>{pickLang(lang, { es: 'Actualizar', ca: 'Actualitzar', en: 'Refresh', zh: '刷新' })}</span>
        </button>
      </div>

      <div className="streamvid-rail sm:grid sm:grid-cols-3 lg:grid-cols-4 sm:overflow-visible no-scrollbar">
        {DEFAULT_PROVIDER_SUMMARIES.map((server) => {
          const warm = summaries[server.id];
          const subtitle = warm
            ? `${warm.counts.live.toLocaleString('es-ES')} TV · ${warm.counts.movies.toLocaleString('es-ES')} Cine · ${warm.counts.series.toLocaleString('es-ES')} Series`
            : pickLang(lang, {
                es: 'Disponible al abrir',
                ca: 'Disponible en obrir',
                en: 'Load on open',
              });

          return (
            <MagneticTiltCard
              key={server.id}
              className="scroll-snap-item shrink-0 min-w-[205px] sm:min-w-0 h-full"
              maxTiltDeg={5}
              sheenTone="rgba(139, 92, 246, 0.16)"
            >
              <button
                type="button"
                data-tv-focusable="true"
                onPointerEnter={() => onPreloadServer?.()}
                onTouchStart={() => onPreloadServer?.()}
                onClick={(e) => handleOpen(server.id, e)}
                className="group w-full h-full flex items-center gap-2.5 min-h-[58px] p-2.5 sm:px-3 rounded-lg bg-[#050509]/80 hover:bg-[#0a0a14]/90 border border-white/[0.08] hover:border-white/22 text-left cursor-pointer active:scale-[0.98] transition-all tv-focus-ring"
              >
                <span
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: `${server.accentColor}1E`,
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
            </MagneticTiltCard>
          );
        })}

        <MagneticTiltCard
          className="scroll-snap-item shrink-0 min-w-[205px] sm:min-w-0 h-full"
          maxTiltDeg={5}
          sheenTone="rgba(255, 255, 255, 0.16)"
        >
          <button
            type="button"
            data-tv-focusable="true"
            onPointerEnter={() => onPreloadServer?.()}
            onTouchStart={() => onPreloadServer?.()}
            onClick={(e) => handleOpen('all', e)}
            className="group w-full h-full flex items-center gap-2.5 min-h-[58px] p-2.5 sm:px-3 rounded-lg bg-[#050509]/85 hover:bg-[#0a0a14]/92 border border-white/[0.1] hover:border-white/25 text-left cursor-pointer active:scale-[0.98] transition-all tv-focus-ring"
          >
            <span className="w-9 h-9 rounded-xl bg-white/[0.09] text-zinc-100 flex items-center justify-center shrink-0">
              <Layers className="w-4 h-4" />
            </span>

            <div className="min-w-0 flex-1">
              <p className="font-display font-bold text-xs sm:text-[13px] text-white truncate">
                {pickLang(lang, {
                  es: 'Catálogo Total',
                  ca: 'Catàleg Total',
                  en: 'All Servers',
                })}
              </p>
              <p className="text-[11px] text-zinc-400 truncate tabular-nums mt-0.5">
                {hasAnyWarm
                  ? `${totals.live.toLocaleString('es-ES')} TV · ${totals.movies.toLocaleString('es-ES')} Cine · ${totals.series.toLocaleString('es-ES')} Series`
                  : pickLang(lang, {
                      es: `${DEFAULT_PROVIDER_SUMMARIES.length} servidores verificados`,
                      ca: `${DEFAULT_PROVIDER_SUMMARIES.length} servidors verificats`,
                      en: `${DEFAULT_PROVIDER_SUMMARIES.length} verified servers`,
                    })}
              </p>
            </div>

            <ChevronRight className="w-4 h-4 text-zinc-600 group-hover:text-white shrink-0 transition-colors" />
          </button>
        </MagneticTiltCard>

        <MagneticTiltCard
          className="scroll-snap-item shrink-0 min-w-[205px] sm:min-w-0 h-full"
          maxTiltDeg={5}
          sheenTone="rgba(239, 68, 68, 0.16)"
        >
          <button
            type="button"
            data-testid="card-china-sport"
            data-tv-focusable="true"
            onPointerEnter={() => onPreloadServer?.()}
            onTouchStart={() => onPreloadServer?.()}
            onClick={(e) => handleOpen('china_sport', e)}
            className="group w-full h-full flex items-center gap-2.5 min-h-[58px] p-2.5 sm:px-3 rounded-lg bg-[#050509]/80 hover:bg-[#0a0a14]/90 border border-red-500/25 hover:border-red-400/55 text-left cursor-pointer active:scale-[0.98] transition-all tv-focus-ring"
          >
            <span className="w-9 h-9 rounded-xl bg-red-500/18 text-red-400 flex items-center justify-center shrink-0">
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
        </MagneticTiltCard>
      </div>
    </section>
  );
};
