import { useCallback, useEffect, useMemo, useState } from 'react';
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

interface SharedCatalogState {
  slots: Record<string, ProviderSlotState>;
  isSyncingAny: boolean;
}

function buildInitialSlots(): Record<string, ProviderSlotState> {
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
}

let sharedState: SharedCatalogState = {
  slots: buildInitialSlots(),
  isSyncingAny: false,
};

const listeners = new Set<() => void>();
let activeSyncCtrl: AbortController | null = null;
let syncStartedOnce = false;

function emitSharedState() {
  for (const listener of listeners) {
    listener();
  }
}

function setSharedState(updater: (prev: SharedCatalogState) => SharedCatalogState) {
  const next = updater(sharedState);
  if (next === sharedState) return;
  sharedState = next;
  emitSharedState();
}

export function applySharedWarmServerSummaries(summaries: WarmProviderServerSummary[]) {
  if (!Array.isArray(summaries) || summaries.length === 0) return;
  setSharedState((prev) => {
    let changed = false;
    const nextSlots = { ...prev.slots };
    for (const s of summaries) {
      const cur = nextSlots[s.providerId];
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
      nextSlots[s.providerId] = {
        ...cur,
        loading: false,
        data:
          cur.data?.status === 'ready'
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
    return changed ? { ...prev, slots: nextSlots } : prev;
  });
}

async function runSharedSync(forceRefresh = false): Promise<void> {
  if (!forceRefresh && syncStartedOnce && activeSyncCtrl && !activeSyncCtrl.signal.aborted) {
    return;
  }
  if (activeSyncCtrl) {
    try {
      activeSyncCtrl.abort();
    } catch {
      // ignore
    }
  }
  const ctrl = new AbortController();
  activeSyncCtrl = ctrl;
  syncStartedOnce = true;

  setSharedState((prev) => {
    const nextSlots: Record<string, ProviderSlotState> = {};
    for (const summary of DEFAULT_PROVIDER_SUMMARIES) {
      const existing = prev.slots[summary.id];
      const keepReady = !forceRefresh && existing?.data?.status === 'ready';
      nextSlots[summary.id] = {
        providerId: summary.id,
        providerName: summary.name,
        accentColor: summary.accentColor,
        loading: !keepReady,
        data: forceRefresh ? null : existing?.data ?? null,
      };
    }
    return {
      slots: nextSlots,
      isSyncingAny: true,
    };
  });

  try {
    await syncAllDefaultProvidersProgressively({
      forceRefresh,
      signal: ctrl.signal,
      onWarmSummaries: (summaries) => {
        if (!ctrl.signal.aborted) {
          applySharedWarmServerSummaries(summaries);
        }
      },
      onProviderResolved: (catalog) => {
        if (ctrl.signal.aborted) return;
        setSharedState((prev) => {
          const existing = prev.slots[catalog.providerId];
          if (!forceRefresh && existing?.data?.status === 'ready' && catalog.status === 'error') {
            return {
              ...prev,
              slots: {
                ...prev.slots,
                [catalog.providerId]: {
                  ...existing,
                  loading: false,
                },
              },
            };
          }
          return {
            ...prev,
            slots: {
              ...prev.slots,
              [catalog.providerId]: {
                providerId: catalog.providerId,
                providerName: catalog.providerName,
                accentColor: existing?.accentColor || '#7C3AED',
                loading: false,
                data: catalog,
              },
            },
          };
        });
      },
    });
  } finally {
    if (activeSyncCtrl === ctrl && !ctrl.signal.aborted) {
      activeSyncCtrl = null;
      setSharedState((prev) => ({ ...prev, isSyncingAny: false }));
    }
  }
}

export function ensureXtreamCatalogSyncStarted(forceRefresh = false): void {
  if (!forceRefresh && syncStartedOnce) return;
  void runSharedSync(forceRefresh);
}

export function useXtreamProvidersCatalog(enabled = true) {
  const [snapshot, setSnapshot] = useState<SharedCatalogState>(sharedState);

  useEffect(() => {
    const syncLocal = () => setSnapshot(sharedState);
    listeners.add(syncLocal);
    syncLocal();
    return () => {
      listeners.delete(syncLocal);
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    ensureXtreamCatalogSyncStarted(false);
  }, [enabled]);

  const applyWarmServerSummaries = useCallback((summaries: WarmProviderServerSummary[]) => {
    applySharedWarmServerSummaries(summaries);
  }, []);

  const refreshAllProviders = useCallback(() => {
    void runSharedSync(true);
  }, []);

  const orderedSlots = useMemo(
    () => DEFAULT_PROVIDER_SUMMARIES.map((s) => snapshot.slots[s.id]).filter(Boolean),
    [snapshot.slots]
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
    slots: snapshot.slots,
    orderedSlots,
    totals,
    isSyncingAny: snapshot.isSyncingAny,
    applyWarmServerSummaries,
    refreshAllProviders,
  };
}
