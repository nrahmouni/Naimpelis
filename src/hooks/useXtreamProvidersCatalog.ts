import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_PROVIDER_SUMMARIES } from '../config/publicProviderSummaries';
import type { ProviderCatalogData } from '../types/providers';
import {
  syncAllDefaultProvidersProgressively,
  type WarmProviderServerSummary,
} from '../services/xtreamProvidersService';

export interface ProviderSlotState {
  providerId: string;
  providerName: string;
  accentColor: string;
  loading: boolean;
  data: ProviderCatalogData | null;
}

export function useXtreamProvidersCatalog(enabled = true) {
  const [slots, setSlots] = useState<Record<string, ProviderSlotState>>(() => {
    const initial: Record<string, ProviderSlotState> = {};
    for (const summary of DEFAULT_PROVIDER_SUMMARIES) {
      initial[summary.id] = {
        providerId: summary.id,
        providerName: summary.name,
        accentColor: summary.accentColor,
        loading: true,
        data: null,
      };
    }
    return initial;
  });

  const [isSyncingAny, setIsSyncingAny] = useState<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);
  const startedOnceRef = useRef<boolean>(false);

  const applyWarmServerSummaries = useCallback((summaries: WarmProviderServerSummary[]) => {
    if (!Array.isArray(summaries) || summaries.length === 0) return;
    setSlots((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const s of summaries) {
        const cur = next[s.providerId];
        if (!cur) continue;
        if (
          cur.data?.status === 'ready' &&
          cur.data.counts.live === s.counts.live &&
          cur.data.counts.movies === s.counts.movies &&
          cur.data.counts.series === s.counts.series &&
          !cur.loading
        ) {
          continue;
        }
        changed = true;
        next[s.providerId] = {
          ...cur,
          loading: false,
          data: cur.data?.status === 'ready'
            ? {
                ...cur.data,
                syncedAt: s.syncedAt || cur.data.syncedAt,
                counts: { ...s.counts },
              }
            : {
                providerId: s.providerId,
                providerName: s.providerName || cur.providerName,
                syncedAt: s.syncedAt || Date.now(),
                status: 'ready',
                counts: { ...s.counts },
                liveCategories: [],
                vodCategories: [],
                seriesCategories: [],
                liveStreams: [],
                vodStreams: [],
                seriesList: [],
              },
        };
      }
      return changed ? next : prev;
    });
  }, []);

  const runSync = useCallback(async (forceRefresh = false) => {
    if (abortRef.current) {
      try {
        abortRef.current.abort();
      } catch {
        // ignore
      }
    }
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setIsSyncingAny(true);

    setSlots((prev) => {
      const next: Record<string, ProviderSlotState> = {};
      for (const summary of DEFAULT_PROVIDER_SUMMARIES) {
        const existing = prev[summary.id];
        const keepReady = !forceRefresh && existing?.data?.status === 'ready';
        next[summary.id] = {
          providerId: summary.id,
          providerName: summary.name,
          accentColor: summary.accentColor,
          loading: !keepReady,
          data: forceRefresh ? null : existing?.data ?? null,
        };
      }
      return next;
    });

    try {
      await syncAllDefaultProvidersProgressively({
        forceRefresh,
        signal: ctrl.signal,
        onWarmSummaries: (summaries) => {
          if (!ctrl.signal.aborted) {
            applyWarmServerSummaries(summaries);
          }
        },
        onProviderResolved: (catalog) => {
          if (ctrl.signal.aborted) return;
          setSlots((prev) => {
            const existing = prev[catalog.providerId];
            if (!forceRefresh && existing?.data?.status === 'ready' && catalog.status === 'error') {
              return {
                ...prev,
                [catalog.providerId]: {
                  ...existing,
                  loading: false,
                },
              };
            }
            return {
              ...prev,
              [catalog.providerId]: {
                providerId: catalog.providerId,
                providerName: catalog.providerName,
                accentColor: existing?.accentColor || '#7C3AED',
                loading: false,
                data: catalog,
              },
            };
          });
        },
      });
    } finally {
      if (abortRef.current === ctrl && !ctrl.signal.aborted) {
        setIsSyncingAny(false);
      }
    }
  }, [applyWarmServerSummaries]);

  useEffect(() => {
    if (!enabled || startedOnceRef.current) return;
    startedOnceRef.current = true;
    void runSync(false);
    return () => {
      if (abortRef.current) {
        try {
          abortRef.current.abort();
        } catch {
          // ignore
        }
      }
    };
  }, [enabled, runSync]);

  const orderedSlots = useMemo(
    () => DEFAULT_PROVIDER_SUMMARIES.map((s) => slots[s.id]).filter(Boolean),
    [slots]
  );

  const totals = useMemo(() => {
    let totalLive = 0;
    let totalMovies = 0;
    let totalSeries = 0;
    let readyCount = 0;
    let loadingCount = 0;
    let errorCount = 0;

    for (const slot of orderedSlots) {
      if (slot.loading) loadingCount += 1;
      if (slot.data?.status === 'ready') {
        readyCount += 1;
        totalLive += slot.data.counts.live;
        totalMovies += slot.data.counts.movies;
        totalSeries += slot.data.counts.series;
      } else if (!slot.loading && slot.data?.status === 'error') {
        errorCount += 1;
      }
    }

    return {
      totalLive,
      totalMovies,
      totalSeries,
      readyCount,
      loadingCount,
      errorCount,
      totalProviders: orderedSlots.length,
    };
  }, [orderedSlots]);

  return {
    slots,
    orderedSlots,
    totals,
    isSyncingAny,
    applyWarmServerSummaries,
    refreshAllProviders: () => void runSync(true),
  };
}
